#! python3
# -*- coding: utf-8 -*-
"""
Runs inside Rhino for "listModeling --resolve". It stays in one Rhino for a whole run and
answers the requests the command leaves in a folder, the mailbox. It never changes a part
or the assembly: it reads them, builds lists into models of their own, and measures.

Rhino is started with /runscript, which is given the command -_RunPythonScript and the
full path of this file. The first line makes Rhino 8 run it under Python 3. The List
Modeling plugin is loaded first: it reads the list a model carries and builds lists.

The mailbox is named by the environment variable _LIST_MODELING_RESOLVE_SESSION. In it:

    session.json       written by the command before Rhino starts:
                         root      the folder a run may write in
                         record    the folder the run keeps its record in
                         viewSize  the width and height of a captured view
                         pluginId  the id of the List Modeling plugin
    ready.json         written here once this script is running
    request-<n>.json   written by the command, one at a time, from 1
    reply-<n>.json     written here, one for each request

Every file is written beside its name and then renamed, so a file that is there is whole.
The folder is looked into five times a second. The loop ends with a request "stop", or
when the folder is gone because the command has ended.

Requests, by their "kind":

    survey   describes the assembly and the parts named, each with the list it starts
             from (a "list:" line of the report, or the list the model carries) and what
             that list builds of it, and captures views
    build    builds lists into models of their own, written where the request says
    compare  compares built models with the parts they replace, object by object
    place    places the parts as the assembly or an assembly list does, built models in
             place of the parts they replace, and measures overlaps and declared fits
    views    pictures of a built model beside the part it replaces
    freeze   writes one object of a part alone into a model of its own
    show     opens a model in the window, with notes, when the run ends
    note     writes a line in Rhino's command line, for the person who looks at the window
    stop     ends the loop, and closes Rhino or opens a model in it

Every reply has "kind", "ok", "problem" and "seconds". "ok" is false only when this script
itself failed; "problem" then holds the traceback. Every request is handled inside try,
because an error outside one ends in a window that waits for a person.

Models are opened with no window (headless), so the document a person sees is never one
of them. A view can only be captured of the document in the window, so for a capture a
model is opened there, and a new empty document takes its place afterwards.
"""

import json
import math
import os
import sys
import time
import traceback

import Rhino
import System

# No __pycache__ folder beside the tool's files.
sys.dont_write_bytecode = True

SESSION_VARIABLE = "_LIST_MODELING_RESOLVE_SESSION"
POLL_SECONDS = 0.2

# More objects than this are not all listed: the largest are.
MOST_OBJECTS = 60
# A part with more closed solids than this gets no total volume: it takes too long.
MOST_SOLIDS_FOR_VOLUME = 60
# The groups of round faces that are listed for one object.
MOST_ROUNDS = 12

# ---- files ------------------------------------------------------------------------------


def read_json(path):
    with open(path, "r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def write_json(path, value):
    part = path + ".part"
    with open(part, "w", encoding="utf-8") as handle:
        handle.write(json.dumps(value, indent=1, sort_keys=True))
    os.replace(part, path)


def same_path(first, second):
    if not first or not second:
        return False
    return os.path.normcase(os.path.realpath(first)) == os.path.normcase(os.path.realpath(second))


def is_inside(path, folder):
    path = os.path.normcase(os.path.realpath(path))
    folder = os.path.normcase(os.path.realpath(folder)).rstrip("\\/")
    return path.startswith(folder + os.sep)


# ---- what a model holds -------------------------------------------------------------------


def number(value, digits=6):
    value = round(float(value), digits)
    return 0.0 if value == 0 else value


def box_values(box):
    if box is None or not box.IsValid:
        return None
    return [[number(box.Min.X), number(box.Min.Y), number(box.Min.Z)], [number(box.Max.X), number(box.Max.Y), number(box.Max.Z)]]


def xform_rows(xform):
    return [[number(getattr(xform, "M%d%d" % (row, column)), 9) for column in range(4)] for row in range(3)]


def units_of(doc):
    return str(doc.ModelUnitSystem).lower()


def all_objects(doc):
    """Every object of a model: the hidden and the locked ones too, which a plain loop over doc.Objects leaves out."""
    settings = Rhino.DocObjects.ObjectEnumeratorSettings()
    settings.NormalObjects = True
    settings.LockedObjects = True
    settings.HiddenObjects = True
    settings.DeletedObjects = False
    settings.IncludeLights = False
    settings.IncludeGrips = False
    return [item for item in doc.Objects.GetObjectList(settings)]


def layer_path(doc, index):
    try:
        layer = doc.Layers.FindIndex(index)
        return "" if layer is None else str(layer.FullPath)
    except Exception:
        return ""


def kind_of(geometry):
    if isinstance(geometry, Rhino.Geometry.Brep):
        return "brep"
    if isinstance(geometry, Rhino.Geometry.Extrusion):
        return "extrusion"
    if isinstance(geometry, Rhino.Geometry.Mesh):
        return "mesh"
    if isinstance(geometry, Rhino.Geometry.SubD):
        return "subd"
    if isinstance(geometry, Rhino.Geometry.Curve):
        return "curve"
    if isinstance(geometry, (Rhino.Geometry.Point, Rhino.Geometry.PointCloud)):
        return "point"
    if isinstance(geometry, Rhino.Geometry.InstanceReferenceGeometry):
        return "block"
    if isinstance(geometry, (Rhino.Geometry.AnnotationBase, Rhino.Geometry.TextDot)):
        return "annotation"
    return "other"


def is_closed(geometry):
    try:
        if isinstance(geometry, (Rhino.Geometry.Brep, Rhino.Geometry.Extrusion, Rhino.Geometry.SubD)):
            return bool(geometry.IsSolid)
        if isinstance(geometry, Rhino.Geometry.Mesh):
            return bool(geometry.IsClosed)
    except Exception:
        pass
    return False


def volume_of(geometry):
    try:
        properties = Rhino.Geometry.VolumeMassProperties.Compute(geometry)
        return None if properties is None else number(abs(properties.Volume), 9)
    except Exception:
        return None


def tight_box(geometry):
    try:
        return geometry.GetBoundingBox(True)
    except Exception:
        return Rhino.Geometry.BoundingBox.Unset


def box_volume(box):
    if box is None or not box.IsValid:
        return 0.0
    return max(box.Max.X - box.Min.X, 0.0) * max(box.Max.Y - box.Min.Y, 0.0) * max(box.Max.Z - box.Min.Z, 0.0)


def round_faces(geometry, tolerance):
    """The round faces of a solid in groups: holes and round outsides, by radius and direction."""
    brep = geometry
    if isinstance(geometry, Rhino.Geometry.Extrusion):
        brep = geometry.ToBrep(True)
    if not isinstance(brep, Rhino.Geometry.Brep):
        return []
    # In a solid that is turned inside out, which a mirrored copy can be, every face looks the other way.
    inward = brep.SolidOrientation == Rhino.Geometry.BrepSolidOrientation.Inward
    groups = {}
    for face in brep.Faces:
        try:
            found, cylinder = face.TryGetCylinder(tolerance)
        except Exception:
            continue
        if not found:
            continue
        axis = cylinder.Axis
        axis.Unitize()
        # One direction for both ways along a line.
        values = [number(axis.X, 4), number(axis.Y, 4), number(axis.Z, 4)]
        first = next((value for value in values if value != 0), 1.0)
        if first < 0:
            values = [number(-value, 4) for value in values]
        domain_u = face.Domain(0)
        domain_v = face.Domain(1)
        u = domain_u.Mid
        v = domain_v.Mid
        point = face.PointAt(u, v)
        # The normal of a face, unlike that of its surface, already points out of the solid.
        normal = face.NormalAt(u, v)
        from_axis = point - cylinder.Center
        from_axis = from_axis - axis * (from_axis * axis)
        hole = ((normal * from_axis) < 0) != inward
        key = (bool(hole), number(cylinder.Radius, 5), tuple(values))
        groups[key] = groups.get(key, 0) + 1
    rounds = [{"hole": key[0], "radius": key[1], "axis": list(key[2]), "faces": count} for key, count in groups.items()]
    rounds.sort(key=lambda item: (-item["faces"], item["radius"]))
    return rounds[:MOST_ROUNDS]


def describe_object(doc, item, tolerance, with_details):
    geometry = item.Geometry
    kind = kind_of(geometry)
    described = {
        "id": str(item.Id),
        "layer": layer_path(doc, item.Attributes.LayerIndex),
        "name": str(item.Name or ""),
        "kind": kind,
        "closed": is_closed(geometry),
        "box": box_values(tight_box(geometry)),
    }
    # Hidden by itself or by its layer. A plain loop over doc.Objects does not give such an object.
    if not item.Visible:
        described["hidden"] = True
    if item.IsLocked:
        described["locked"] = True
    if kind == "block":
        described["block"] = str(item.InstanceDefinition.Name) if item.InstanceDefinition is not None else ""
    if with_details:
        described["volume"] = volume_of(geometry) if described["closed"] else None
        if kind == "brep":
            described["faces"] = int(geometry.Faces.Count)
        if kind in ("brep", "extrusion"):
            described["rounds"] = round_faces(geometry, tolerance)
    return described


def inventory(doc):
    """A model as the command passes it on: units, layers, and its objects, the largest first."""
    tolerance = float(doc.ModelAbsoluteTolerance)
    items = all_objects(doc)
    sized = []
    layers = {}
    solids = 0
    for item in items:
        geometry = item.Geometry
        path = layer_path(doc, item.Attributes.LayerIndex)
        layers[path] = layers.get(path, 0) + 1
        if is_closed(geometry):
            solids += 1
        sized.append((box_volume(tight_box(geometry)), item))
    sized.sort(key=lambda pair: -pair[0])
    listed = [describe_object(doc, item, tolerance, True) for _, item in sized[:MOST_OBJECTS]]
    return {
        "units": units_of(doc),
        "tolerance": number(tolerance, 9),
        "layers": [{"path": path, "objects": count} for path, count in sorted(layers.items())],
        "objects": listed,
        "count": len(items),
        "solids": solids,
        "more": max(len(items) - len(listed), 0),
    }


def linked_definitions(doc):
    linked = []
    for definition in doc.InstanceDefinitions.GetList(True):
        if definition is None or definition.IsReference:
            continue
        kind = definition.UpdateType
        if kind == Rhino.DocObjects.InstanceDefinitionUpdateType.Linked or kind == Rhino.DocObjects.InstanceDefinitionUpdateType.LinkedAndEmbedded:
            linked.append(definition)
    return linked


def block_box(item):
    """The box of a placed block in the coordinates of the assembly."""
    box = tight_box(item.Geometry)
    if box.IsValid:
        return box

    def members_box(definition, xform, depth):
        union = Rhino.Geometry.BoundingBox.Unset
        if definition is None or depth > 8:
            return union
        for member in definition.GetObjects():
            if isinstance(member, Rhino.DocObjects.InstanceObject):
                inner = members_box(member.InstanceDefinition, xform * member.InstanceXform, depth + 1)
            else:
                inner = member.Geometry.GetBoundingBox(xform)
            if inner.IsValid:
                union.Union(inner)
        return union

    return members_box(item.InstanceDefinition, item.InstanceXform, 0)


def describe_assembly(doc):
    tolerance = float(doc.ModelAbsoluteTolerance)
    placements = []
    objects = []
    for item in all_objects(doc):
        if isinstance(item, Rhino.DocObjects.InstanceObject):
            definition = item.InstanceDefinition
            file = "" if definition is None else str(definition.SourceArchive or "")
            placements.append({
                "block": "" if definition is None else str(definition.Name),
                "file": file,
                "linked": definition is not None and any(definition.Index == linked.Index for linked in linked_definitions(doc)),
                "layer": layer_path(doc, item.Attributes.LayerIndex),
                "name": str(item.Name or ""),
                "xform": xform_rows(item.InstanceXform),
                "box": box_values(block_box(item)),
            })
        else:
            objects.append(describe_object(doc, item, tolerance, True))
    return {"units": units_of(doc), "tolerance": number(tolerance, 9), "placements": placements, "objects": objects}


# ---- views ----------------------------------------------------------------------------------

VIEWS = {
    "perspective": "Perspective",
    "top": "Top",
    "front": "Front",
    "right": "Right",
}


def let_go_of_the_window_document(model=None):
    """A new, empty document in the window, so that no model stays open and locked there."""
    active = Rhino.RhinoDoc.ActiveDoc
    if active is not None:
        active.Modified = False
    Rhino.RhinoApp.RunScript("_-New _None", False)
    # Rhino takes the lock file of the model away a moment later. A write that came before
    # that would take the model for one a person has open.
    if model:
        waited = 0.0
        while os.path.exists(model + ".rhl") and waited < 10.0:
            Rhino.RhinoApp.Wait()
            time.sleep(POLL_SECONDS)
            waited += POLL_SECONDS


def capture_views(model, names, folder, prefix, size):
    """Opens a model in the window, captures the views that are named as PNG files, and lets go of the model."""
    written = []
    active = Rhino.RhinoDoc.ActiveDoc
    if active is not None:
        active.Modified = False
    Rhino.RhinoApp.RunScript('_-Open "' + model + '"', False)
    doc = Rhino.RhinoDoc.ActiveDoc
    if doc is None or not same_path(str(doc.Path or ""), model):
        raise RuntimeError("Rhino did not open the model for its views: " + model)
    try:
        view = doc.Views.ActiveView
        if view is None:
            views = doc.Views.GetViewList(True, False)
            view = views[0] if views is not None and len(views) > 0 else None
        if view is None:
            raise RuntimeError("the model has no view to capture: " + model)
        shaded = Rhino.Display.DisplayModeDescription.FindByName("Shaded")
        viewport = view.ActiveViewport
        for name in names:
            projection = getattr(Rhino.Display.DefinedViewportProjection, VIEWS[name])
            viewport.SetProjection(projection, VIEWS[name], False)
            if shaded is not None:
                viewport.DisplayMode = shaded
            viewport.ZoomExtents()
            view.Redraw()
            Rhino.RhinoApp.Wait()

            capture = Rhino.Display.ViewCapture()
            capture.Width = int(size[0])
            capture.Height = int(size[1])
            capture.ScaleScreenItems = False
            capture.DrawAxes = False
            capture.DrawGrid = False
            capture.DrawGridAxes = False
            capture.TransparentBackground = False
            bitmap = capture.CaptureToBitmap(view)
            if bitmap is None:
                raise RuntimeError("the view %s could not be captured" % name)
            path = os.path.join(folder, "%s-%s.png" % (prefix, name))
            bitmap.Save(path, System.Drawing.Imaging.ImageFormat.Png)
            bitmap.Dispose()
            written.append(path)
    finally:
        let_go_of_the_window_document(model)
    return written


# ---- the plugin -----------------------------------------------------------------------------

# The List Modeling plugin builds every list. Its classes are reached once it is loaded.
PLUGIN = {"version": "", "problem": "", "ListStore": None, "ListRunner": None}


def load_plugin(session):
    """Loads the List Modeling plugin and reaches its list store and its runner. Returns its version, or an empty text."""
    try:
        plugin_id = System.Guid(session.get("pluginId", ""))
        if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
            Rhino.PlugIns.PlugIn.LoadPlugIn(plugin_id)
        if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
            PLUGIN["problem"] = "The List Modeling plugin is not installed in this Rhino, so no list can be built."
            return ""
        scripting = Rhino.RhinoApp.GetPlugInObject("ListModeling")
        from ListModeling.Core import ListStore
        from ListModeling.Core.Runtime import ListRunner
        PLUGIN["ListStore"] = ListStore
        PLUGIN["ListRunner"] = ListRunner
        PLUGIN["version"] = "" if scripting is None else str(scripting.Version)
        return PLUGIN["version"]
    except Exception:
        PLUGIN["problem"] = "The List Modeling plugin could not be loaded: " + traceback.format_exc().strip().splitlines()[-1]
        return ""


def need_plugin():
    if PLUGIN["ListRunner"] is None:
        raise RuntimeError(PLUGIN["problem"] or "The List Modeling plugin is not loaded.")


def list_in(doc):
    """The list a model carries, or an empty text."""
    if PLUGIN["ListStore"] is None:
        return ""
    try:
        return str(PLUGIN["ListStore"].GetText(doc.RuntimeSerialNumber) or "")
    except Exception:
        return ""


def open_model(path):
    doc = Rhino.RhinoDoc.OpenHeadless(path)
    if doc is None:
        raise RuntimeError("Rhino did not open the model: " + path)
    return doc


UNIT_SYSTEMS = {
    "millimeters": Rhino.UnitSystem.Millimeters,
    "centimeters": Rhino.UnitSystem.Centimeters,
    "meters": Rhino.UnitSystem.Meters,
    "inches": Rhino.UnitSystem.Inches,
    "feet": Rhino.UnitSystem.Feet,
}


def build_list(text, name, base_folder, units, tolerance, out=None):
    """
    Builds a list into a new model with no window, in the units and at the tolerance given,
    as a person would by running it on an empty model of that part. With out, the model is
    written there and carries the list. Returns the model, still open, and what the run said.
    """
    need_plugin()
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    doc.ModelUnitSystem = units
    doc.ModelAbsoluteTolerance = tolerance
    started = time.time()
    report = PLUGIN["ListRunner"].RunText(doc, text, name, base_folder or None)
    said = {
        "errors": [str(line) for line in report.Errors],
        "warnings": [str(line) for line in report.Warnings],
        "messages": [str(line) for line in report.Messages],
        "seconds": round(time.time() - started, 2),
    }
    PLUGIN["ListStore"].ReplaceText(doc.RuntimeSerialNumber, text)
    if out:
        folder = os.path.dirname(out)
        if folder and not os.path.isdir(folder):
            os.makedirs(folder)
        if not doc.Write3dmFile(out, Rhino.FileIO.FileWriteOptions()):
            raise RuntimeError("Rhino did not write the built model: " + out)
        said["written"] = out
    return doc, said


# ---- shapes, and how far apart two are ---------------------------------------------------------

# How many points of a shape's surface are measured against another shape.
MOST_SAMPLES = 20000


class Shape(object):
    """One object of a model that has a surface: a brep (extrusions are made breps) or a mesh."""

    def __init__(self, item, geometry, layer, name, transform=None):
        self.id = str(item.Id) if item is not None else ""
        self.layer = layer
        self.name = name
        brep = None
        mesh = None
        if isinstance(geometry, Rhino.Geometry.Extrusion):
            brep = geometry.ToBrep(True)
        elif isinstance(geometry, Rhino.Geometry.Brep):
            brep = geometry.DuplicateBrep()
        elif isinstance(geometry, Rhino.Geometry.Mesh):
            mesh = geometry.DuplicateMesh()
        elif isinstance(geometry, Rhino.Geometry.SubD):
            mesh = Rhino.Geometry.Mesh.CreateFromSubD(geometry, 2)
        if transform is not None:
            if brep is not None:
                brep.Transform(transform)
            if mesh is not None:
                mesh.Transform(transform)
        self.brep = brep
        self.mesh = mesh
        self.kind = "brep" if brep is not None else "mesh"
        target = brep if brep is not None else mesh
        self.box = target.GetBoundingBox(True) if target is not None else Rhino.Geometry.BoundingBox.Unset
        self.closed = bool(brep.IsSolid) if brep is not None else bool(mesh is not None and mesh.IsClosed)
        if isinstance(geometry, Rhino.Geometry.InstanceReferenceGeometry) and item is not None:
            # A placed block, whole: judged by its box only.
            self.kind = "block"
            self.box = block_box(item)
            if transform is not None and self.box.IsValid:
                self.box.Transform(transform)
        self._volume = None
        self._samples = None
        self._fine = None

    @property
    def usable(self):
        return (self.brep is not None or self.mesh is not None or self.kind == "block") and self.box.IsValid

    def volume(self):
        if self._volume is None and self.closed:
            self._volume = volume_of(self.brep if self.brep is not None else self.mesh)
        return self._volume

    def fine_mesh(self, tolerance):
        """A mesh of the surface within the tolerance of the model, made once. A brep's own
        closest point is exact but slow on a solid of many faces; this mesh is within the
        tolerance, far inside the limits a comparison uses."""
        if self._fine is None:
            if self.mesh is not None:
                self._fine = self.mesh
            else:
                # The fast render settings, held to the tolerance: on a board of 1654 faces this took
                # 0.7 s and 76,000 points, where the default settings took 11 to 19 s and 720,000.
                parameters = Rhino.Geometry.MeshingParameters.FastRenderMesh
                parameters.Tolerance = tolerance
                mesh = Rhino.Geometry.Mesh()
                for piece in Rhino.Geometry.Mesh.CreateFromBrep(self.brep, parameters) or []:
                    mesh.Append(piece)
                self._fine = mesh
        return self._fine

    def samples(self, tolerance):
        """Points on the surface: the vertices of its fine mesh and the centers of its faces, at
        most MOST_SAMPLES, spread evenly. The centers matter: a hole's wall meshed with one row of
        faces has its vertices only on its rims, which lie on the faces of a solid without the
        hole; its centers are halfway down."""
        if self._samples is None:
            mesh = self.fine_mesh(tolerance)
            points = [Rhino.Geometry.Point3d(vertex) for vertex in mesh.Vertices]
            points += [mesh.Faces.GetFaceCenter(index) for index in range(mesh.Faces.Count)]
            if len(points) > MOST_SAMPLES:
                step = len(points) / float(MOST_SAMPLES)
                points = [points[int(index * step)] for index in range(MOST_SAMPLES)]
            self._samples = points
        return self._samples

    def closest(self, point, tolerance):
        return self.fine_mesh(tolerance).ClosestPoint(point)

    def inside(self, point, tolerance):
        if not self.closed:
            return False
        if self.brep is not None:
            return bool(self.brep.IsPointInside(point, tolerance, True))
        return bool(self.mesh.IsPointInside(point, tolerance, True))

    def describe(self, with_volume=True):
        described = {"layer": self.layer, "name": self.name, "kind": self.kind, "closed": self.closed,
                     "box": box_values(self.box)}
        if with_volume:
            described["volume"] = self.volume()
        return described


def shapes_of(doc, transform=None, scale=1.0, shown_only=True, blocks=True):
    """The objects of a model that have a surface, as Shapes, in the coordinates of the model
    or moved by transform after scale. Block instances are taken apart into their objects,
    kept whole with blocks "whole" (judged by their box), or left out without blocks."""
    shapes = []
    others = 0
    move = transform
    if abs(scale - 1.0) > 1e-12:
        scaling = Rhino.Geometry.Transform.Scale(Rhino.Geometry.Point3d.Origin, scale)
        move = scaling if transform is None else transform * scaling
    for item in all_objects(doc):
        if shown_only and not item.Visible:
            continue
        layer = layer_path(doc, item.Attributes.LayerIndex)
        name = str(item.Name or "")
        if isinstance(item, Rhino.DocObjects.InstanceObject):
            if not blocks:
                continue
            if blocks == "whole":
                shape = Shape(item, item.Geometry, layer, name, move)
                if shape.usable:
                    shapes.append(shape)
                continue
            for geometry, inner in block_members(item):
                whole = inner if move is None else move * inner
                shape = Shape(None, geometry, layer, name, whole)
                if shape.usable:
                    shapes.append(shape)
            continue
        shape = Shape(item, item.Geometry, layer, name, move)
        if shape.usable:
            shapes.append(shape)
        else:
            others += 1
    return shapes, others


def block_members(item, depth=0):
    """The objects of a placed block with the transform that puts each where it shows."""
    found = []
    definition = item.InstanceDefinition
    if definition is None or depth > 8:
        return found
    for member in definition.GetObjects():
        if isinstance(member, Rhino.DocObjects.InstanceObject):
            for geometry, inner in block_members(member, depth + 1):
                found.append((geometry, item.InstanceXform * inner))
        elif isinstance(member.Geometry, (Rhino.Geometry.Brep, Rhino.Geometry.Extrusion, Rhino.Geometry.Mesh)):
            found.append((member.Geometry, item.InstanceXform))
    return found


def one_way(first, second, tolerance, signed=True, reach=None):
    """
    The points of first measured against second: the largest distance, and with signed the
    smallest signed distance (less than 0 when a point of first is inside second), with
    where. With reach, only the points within that much of second's box are measured, and
    the smallest is None when none is.
    """
    farthest = 0.0
    nearest = None
    nearest_at = None
    grown = None
    if reach is not None:
        grown = Rhino.Geometry.BoundingBox(second.box.Min, second.box.Max)
        grown.Inflate(reach)
    for point in first.samples(tolerance):
        if grown is not None and not grown.Contains(point):
            continue
        found = second.closest(point, tolerance)
        distance = point.DistanceTo(found)
        if distance > farthest:
            farthest = distance
        if signed:
            value = -distance if second.inside(point, tolerance) else distance
            if nearest is None or value < nearest:
                nearest = value
                nearest_at = point
    return farthest, nearest, nearest_at


def boxes_near(first, second, margin):
    grown = Rhino.Geometry.BoundingBox(first.Min, first.Max)
    grown.Inflate(margin)
    return (grown.Min.X <= second.Max.X and second.Min.X <= grown.Max.X and
            grown.Min.Y <= second.Max.Y and second.Min.Y <= grown.Max.Y and
            grown.Min.Z <= second.Max.Z and second.Min.Z <= grown.Max.Z)


def point_values(point):
    return None if point is None else [number(point.X), number(point.Y), number(point.Z)]


# ---- comparing a built part with the part it replaces ---------------------------------------------


def limits_for(doc, limits):
    """The limits of a comparison in the model's units: extents within 2 x the tolerance,
    volume within 1 percent, surfaces within 0.1 mm, unless the request says otherwise."""
    tolerance = float(doc.ModelAbsoluteTolerance)
    per_mm = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.ModelUnitSystem)
    limits = limits or {}
    return {
        "extents": float(limits.get("extents", 2 * tolerance)),
        "volume": float(limits.get("volume", 0.01)),
        "surface": float(limits.get("surfaceMm", 0.1)) * per_mm,
    }


def compare_shapes(old, new, tolerance, limits):
    """The numbers of one pair: how far their boxes, their volumes and their surfaces are apart."""
    extents = 0.0
    for first, second in ((old.box.Min, new.box.Min), (old.box.Max, new.box.Max)):
        extents = max(extents, abs(first.X - second.X), abs(first.Y - second.Y), abs(first.Z - second.Z))
    if old.kind == "block" or new.kind == "block":
        # A block is judged by its box; only another block can be the same as one.
        same = old.kind == new.kind and extents <= limits["extents"]
        return {"extents": number(extents, 6), "volume": [None, None], "volumeChange": None, "surface": None, "same": bool(same)}
    volume_change = None
    old_volume, new_volume = old.volume(), new.volume()
    if old_volume and new_volume is not None:
        volume_change = (new_volume - old_volume) / old_volume
    forth, _, _ = one_way(old, new, tolerance, signed=False)
    back, _, _ = one_way(new, old, tolerance, signed=False)
    surface = max(forth, back)
    same = (extents <= limits["extents"] and surface <= limits["surface"] and
            (volume_change is None or abs(volume_change) <= limits["volume"]))
    return {
        "extents": number(extents, 6),
        "volume": [old_volume, new_volume],
        "volumeChange": None if volume_change is None else number(volume_change, 6),
        "surface": number(surface, 6),
        "same": bool(same),
    }


def match_shapes(old_shapes, new_shapes):
    """Pairs the objects of two models: by layer and name first, then by the nearest center.
    Returns the pairs and what is left of each side."""
    pairs = []
    old_left = list(old_shapes)
    new_left = list(new_shapes)

    def key(shape):
        return (shape.layer.lower(), shape.name.lower())

    for old in list(old_left):
        if not old.name:
            continue
        candidates = [new for new in new_left if key(new) == key(old)]
        if not candidates:
            continue
        center = old.box.Center
        best = min(candidates, key=lambda new: new.box.Center.DistanceTo(center))
        pairs.append((old, best, "name"))
        old_left.remove(old)
        new_left.remove(best)

    # What is left is paired nearest first, as long as the centers are within half the larger box.
    options = []
    for old in old_left:
        for new in new_left:
            distance = old.box.Center.DistanceTo(new.box.Center)
            reach = 0.5 * max(old.box.Diagonal.Length, new.box.Diagonal.Length)
            if distance <= reach:
                options.append((distance, old, new))
    options.sort(key=lambda option: option[0])
    for distance, old, new in options:
        if old in old_left and new in new_left:
            pairs.append((old, new, "place"))
            old_left.remove(old)
            new_left.remove(new)
    return pairs, old_left, new_left


# More objects of one layer and name than this, left unmatched, are given as one group.
MOST_ALIKE = 3


def unmatched(status, side, shapes):
    """The objects one side has and the other does not, each with its box; many of one layer
    and name are one entry with their count and the box around them all."""
    groups = {}
    order = []
    for shape in shapes:
        key = (shape.layer, shape.name, shape.kind)
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(shape)
    entries = []
    for key in order:
        members = groups[key]
        if len(members) <= MOST_ALIKE:
            entries += [{"status": status, side: shape.describe(False)} for shape in members]
            continue
        box = Rhino.Geometry.BoundingBox.Unset
        for shape in members:
            box.Union(shape.box)
        entries.append({"status": status, "count": len(members),
                        side: {"layer": key[0], "name": key[1], "kind": key[2], "box": box_values(box)}})
    return entries


def compare_models(old_doc, new_doc, limits=None):
    """
    How a built model differs from the part it replaces, object by object. Each object of the
    part is "same", "different" (with numbers), or "not built"; each object only the built
    model has is "extra". The units of the two must be the same: a built model is made in
    the part's units.
    """
    tolerance = float(old_doc.ModelAbsoluteTolerance)
    scale = Rhino.RhinoMath.UnitScale(new_doc.ModelUnitSystem, old_doc.ModelUnitSystem)
    limits = limits_for(old_doc, limits)
    old_shapes, old_others = shapes_of(old_doc, blocks="whole")
    new_shapes, new_others = shapes_of(new_doc, scale=scale, blocks="whole")
    pairs, missing, extra = match_shapes(old_shapes, new_shapes)
    objects = []
    for old, new, how in pairs:
        numbers = compare_shapes(old, new, tolerance, limits)
        entry = {"status": "same" if numbers["same"] else "different", "matchedBy": how,
                 "part": old.describe(), "built": new.describe()}
        entry.update(numbers)
        objects.append(entry)
    objects += unmatched("not built", "part", missing)
    objects += unmatched("extra", "built", extra)
    counts = {}
    for entry in objects:
        counts[entry["status"]] = counts.get(entry["status"], 0) + entry.get("count", 1)
    return {
        "units": units_of(old_doc),
        "limits": {"extents": number(limits["extents"], 6), "volume": limits["volume"], "surface": number(limits["surface"], 6)},
        "counts": counts,
        "objects": objects,
        "otherObjects": {"part": old_others, "built": new_others},
    }


# ---- requests ---------------------------------------------------------------------------------------


def survey(request, session):
    """
    The assembly, the parts the request names, each with the list it starts from and what
    that list builds of it (its coverage), and the views. A part's list is the one the
    request gives (a "list:" line of the report) or else the one the model carries.
    """
    reply = {"assembly": None, "parts": {}, "views": [], "viewProblem": ""}
    times = {}

    started = time.time()
    doc = open_model(request["assembly"])
    try:
        reply["assembly"] = describe_assembly(doc)
        reply["assembly"]["list"] = list_in(doc)
    finally:
        doc.Dispose()
    times["assembly"] = round(time.time() - started, 1)

    given = dict((os.path.normcase(os.path.realpath(key)), value) for key, value in request.get("lists", {}).items())
    coverage_folder = request.get("coverageFolder")
    for path in request.get("parts", []):
        started = time.time()
        part = Rhino.RhinoDoc.OpenHeadless(path)
        if part is None:
            reply["parts"][path] = {"problem": "Rhino did not open it"}
            continue
        stages = {"open": round(time.time() - started, 1)}
        try:
            mark = time.time()
            described = inventory(part)
            stages["inventory"] = round(time.time() - mark, 1)
            source, text, folder = "none", "", os.path.dirname(path)
            listed = given.get(os.path.normcase(os.path.realpath(path)))
            if listed:
                source, text, folder = "report", listed["text"], listed.get("folder") or folder
            else:
                text = list_in(part)
                if text.strip():
                    source = "embedded"
            described["list"] = {"source": source, "lines": len(text.splitlines()), "text": text}
            if text.strip() and request.get("coverage", True) and PLUGIN["ListRunner"] is not None:
                out = None
                if coverage_folder:
                    out = os.path.join(coverage_folder, os.path.splitext(os.path.basename(path))[0] + ".3dm")
                mark = time.time()
                built, said = build_list(text, os.path.basename(path), folder, part.ModelUnitSystem, part.ModelAbsoluteTolerance, out)
                stages["build"] = round(time.time() - mark, 1)
                try:
                    mark = time.time()
                    described["coverage"] = {"build": said, "compare": compare_models(part, built, request.get("limits"))}
                    stages["compare"] = round(time.time() - mark, 1)
                finally:
                    built.Dispose()
            described["times"] = stages
            reply["parts"][path] = described
        finally:
            part.Dispose()
        times[os.path.basename(path)] = round(time.time() - started, 1)

    views = request.get("views")
    if views:
        started = time.time()
        size = session.get("viewSize", [800, 450])
        try:
            reply["views"] += capture_views(request["assembly"], ["perspective", "top", "front", "right"], views["folder"], "assembly", size)
            if views.get("master"):
                reply["views"] += capture_views(views["master"], ["perspective", "front"], views["folder"], "master", size)
        except Exception:
            # A survey without pictures is still a survey: the numbers are what a list is written from.
            reply["viewProblem"] = traceback.format_exc()
        times["views"] = round(time.time() - started, 1)
    reply["times"] = times
    return reply


def units_and_tolerance(item):
    """The units and tolerance to build an item in: those of the model it is like, or those it names."""
    like = item.get("like")
    if like:
        doc = open_model(like)
        try:
            return doc.ModelUnitSystem, float(doc.ModelAbsoluteTolerance)
        finally:
            doc.Dispose()
    units = UNIT_SYSTEMS.get(str(item.get("units", "inches")).lower(), Rhino.UnitSystem.Inches)
    tolerance = float(item.get("tolerance", 0.001 if units == Rhino.UnitSystem.Inches else 0.01))
    return units, tolerance


def build(request, session):
    """Builds each list of the request into a model of its own, written where the request says."""
    need_plugin()
    built = []
    for item in request.get("items", []):
        started = time.time()
        units, tolerance = units_and_tolerance(item)
        doc, said = build_list(item["text"], item.get("name", "list"), item.get("baseFolder"), units, tolerance, item.get("out"))
        try:
            shapes, others = shapes_of(doc)
            said["objects"] = [shape.describe() for shape in shapes]
            said["otherObjects"] = others
            said["units"] = units_of(doc)
            said["tolerance"] = number(tolerance, 9)
        finally:
            doc.Dispose()
        said["name"] = item.get("name", "")
        said["seconds"] = round(time.time() - started, 2)
        built.append(said)
    return {"built": built}


def compare(request, session):
    """Compares each built model with the part it replaces."""
    results = []
    for pair in request.get("pairs", []):
        started = time.time()
        old = open_model(pair["part"])
        new = open_model(pair["built"])
        try:
            result = compare_models(old, new, pair.get("limits"))
        finally:
            new.Dispose()
            old.Dispose()
        result["part"] = pair["part"]
        result["built"] = pair["built"]
        result["seconds"] = round(time.time() - started, 2)
        results.append(result)
    return {"compared": results}


def placements_of(doc):
    """What an assembly places: each block with the file it links and its transform, and its own objects."""
    placed = []
    for item in all_objects(doc):
        if not item.Visible or not isinstance(item, Rhino.DocObjects.InstanceObject):
            continue
        definition = item.InstanceDefinition
        placed.append({
            "file": "" if definition is None else str(definition.SourceArchive or ""),
            "block": "" if definition is None else str(definition.Name),
            "name": str(item.Name or ""),
            "xform": item.InstanceXform,
            "item": item,
        })
    return placed


# Points of one placed part that are measured against another, at most, in the region
# where their boxes meet: densely where their surfaces cross or a fit is declared, and
# coarsely for the gap of two parts that do not cross.
MOST_PLACE_SAMPLES = 20000
COARSE_PLACE_SAMPLES = 3000

# Where the time of a place request goes, for its reply: meshing, and the points asked of
# the solids themselves.
PLACE_TIMES = {"mesh": 0.0, "inside": 0.0, "asked": 0}

# When Rhino last handled its window during a long measure.
LAST_BREATH = [0.0]


def breathe():
    """
    Lets Rhino handle its window about twice a second during a long measure. Placing every
    part of a large assembly takes many minutes on Rhino's window thread, and a window that
    handles nothing for that long is marked as not responding.
    """
    now = time.time()
    if now - LAST_BREATH[0] >= 0.5:
        LAST_BREATH[0] = now
        Rhino.RhinoApp.Wait()


def item_mesh(item, tolerance):
    """
    One mesh of every shape of a placed part, for its distances: fine for a part that is
    measured or named in a fit, and for any other part the file's own render meshes, or a
    coarse mesh where a face has none.
    """
    if "mesh" in item:
        return item["mesh"]
    meshing = time.time()
    mesh = Rhino.Geometry.Mesh()
    for shape in item["shapes"]:
        if shape.mesh is not None:
            mesh.Append(shape.mesh)
            continue
        # The inside test of signed_gap reads the normals of the faces, which must point out
        # of the solid: a solid that is oriented inward has its mesh turned.
        inward = shape.brep.IsSolid and shape.brep.SolidOrientation == Rhino.Geometry.BrepSolidOrientation.Inward
        pieces = None
        if not item["fine"]:
            cached = []
            for face in shape.brep.Faces:
                piece = face.GetMesh(Rhino.Geometry.MeshType.Render)
                if piece is None:
                    cached = None
                    break
                # A face's own mesh follows its surface, not the face: a reversed face is turned.
                if face.OrientationIsReversed:
                    piece = piece.DuplicateMesh()
                    piece.Flip(True, True, True)
                cached.append(piece)
            if cached:
                pieces = cached
            else:
                parameters = Rhino.Geometry.MeshingParameters.FastRenderMesh
        else:
            parameters = Rhino.Geometry.MeshingParameters.Default
            parameters.Tolerance = tolerance
            parameters.MaximumEdgeLength = max(shape.box.Diagonal.Length / 40.0, 1e-6)
        if pieces is None:
            pieces = list(Rhino.Geometry.Mesh.CreateFromBrep(shape.brep, parameters) or [])
        for piece in pieces:
            if inward:
                piece = piece.DuplicateMesh()
                piece.Flip(True, True, True)
            mesh.Append(piece)
    item["mesh"] = mesh
    PLACE_TIMES["mesh"] += time.time() - meshing
    return mesh


def item_faces(item, tolerance):
    """
    The faces of a placed part's mesh as plain numbers, made once: for each face its corners
    as tuples, its box (low and high corner) and its area.
    """
    if "faces" not in item:
        mesh = item_mesh(item, tolerance)
        corners = [(float(vertex.X), float(vertex.Y), float(vertex.Z)) for vertex in mesh.Vertices]
        faces = []
        for index in range(mesh.Faces.Count):
            face = mesh.Faces[index]
            ids = (face.A, face.B, face.C, face.D) if face.IsQuad else (face.A, face.B, face.C)
            points = [corners[at] for at in ids]
            low = tuple(min(point[k] for point in points) for k in range(3))
            high = tuple(max(point[k] for point in points) for k in range(3))
            area = triangle_area(points[0], points[1], points[2])
            if len(points) == 4:
                area += triangle_area(points[0], points[2], points[3])
            faces.append((points, low, high, area))
        item["faces"] = faces
    return item["faces"]


def triangle_area(a, b, c):
    u = [b[k] - a[k] for k in range(3)]
    v = [c[k] - a[k] for k in range(3)]
    cross = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    return 0.5 * math.sqrt(sum(value * value for value in cross))


def distance(first, second):
    return math.sqrt(sum((first[k] - second[k]) ** 2 for k in range(3)))


def face_points(points, spacing):
    """
    Points spread over one mesh face, no farther apart than spacing, and at least one row
    along a face however narrow it is: a mesh of a long side (an extruded wall, a wire) has
    vertices only at its ends, and these points measure it along its length.
    """
    a, b, c = points[0], points[1], points[2]
    found = []
    if len(points) == 4:
        d = points[3]
        across = max(1, int(math.ceil(max(distance(a, b), distance(d, c)) / spacing)))
        along = max(1, int(math.ceil(max(distance(b, c), distance(a, d)) / spacing)))
        for i in range(across):
            s = (i + 0.5) / across
            low = [a[k] + (b[k] - a[k]) * s for k in range(3)]
            high = [d[k] + (c[k] - d[k]) * s for k in range(3)]
            for j in range(along):
                t = (j + 0.5) / along
                found.append(tuple(low[k] + (high[k] - low[k]) * t for k in range(3)))
    else:
        count = max(1, int(math.ceil(max(distance(a, b), distance(b, c), distance(c, a)) / spacing)))
        for i in range(count):
            for j in range(count - i):
                s = (i + 1.0 / 3.0) / count
                t = (j + 1.0 / 3.0) / count
                found.append(tuple(a[k] + (b[k] - a[k]) * s + (c[k] - a[k]) * t for k in range(3)))
    return found


def region_samples(item, region, spacing, tolerance, most=None):
    """
    Points on a placed part's surface inside a region (a box): the corners of the faces that
    reach into it and points spread over those faces, no farther apart than spacing, or
    farther when the region would take more than most (MOST_PLACE_SAMPLES).
    """
    most = most or MOST_PLACE_SAMPLES
    low = (region.Min.X, region.Min.Y, region.Min.Z)
    high = (region.Max.X, region.Max.Y, region.Max.Z)
    chosen = [face for face in item_faces(item, tolerance) if all(face[1][k] <= high[k] and face[2][k] >= low[k] for k in range(3))]
    area = sum(face[3] for face in chosen)
    room = max(most - 4 * len(chosen), most // 4)
    spacing = max(spacing, math.sqrt(area / float(room)))
    inside = lambda point: all(low[k] <= point[k] <= high[k] for k in range(3))
    points = set()
    for face in chosen:
        for point in face[0]:
            if inside(point):
                points.add(point)
        for point in face_points(face[0], spacing):
            if inside(point):
                points.add(point)
    return [Rhino.Geometry.Point3d(*point) for point in points]


def signed_gap(first, second, reach, tolerance, within=None, most=None):
    """
    The smallest signed distance from the points of one placed part to another, within
    reach of the other's box: less than 0 at a point inside one of its closed solids. The
    points are those of the region where the two boxes, grown by reach, meet (and within, a
    box, when it is given), spread at most reach apart, at most most of them. The distance
    is to the other's mesh. A point that lies within the box of
    one of the other's closed solids and not clearly in front of the face of the mesh nearest
    to it is asked of the solids themselves: only those few points, since asking a solid of
    thousands takes minutes, and a mesh's normals alone are not to be trusted (a thread's
    can point in).
    """
    grown = Rhino.Geometry.BoundingBox(second["box"].Min, second["box"].Max)
    grown.Inflate(reach)
    near = Rhino.Geometry.BoundingBox(first["box"].Min, first["box"].Max)
    near.Inflate(reach)
    region = Rhino.Geometry.BoundingBox.Intersection(grown, near)
    if region.IsValid and within is not None:
        region = Rhino.Geometry.BoundingBox.Intersection(region, within)
    if not region.IsValid:
        return None, None
    target = item_mesh(second, tolerance)
    if target.FaceNormals.Count != target.Faces.Count:
        target.FaceNormals.ComputeFaceNormals()
    solids = [shape.box for shape in second["shapes"] if shape.closed]
    nearest, where = None, None
    for point in region_samples(first, region, max(reach, tolerance), tolerance, most):
        breathe()
        found = target.ClosestMeshPoint(point, 0.0)
        if found is None:
            continue
        at = found.Point
        distance_to = point.DistanceTo(at)
        inside = False
        if any(box.Contains(point) for box in solids):
            # Clearly in front of the nearest face is outside. Behind it, or beside it (in its
            # plane, past its edge), the solids are asked.
            normal = target.FaceNormals[found.FaceIndex]
            facing = (point.X - at.X) * normal.X + (point.Y - at.Y) * normal.Y + (point.Z - at.Z) * normal.Z
            if facing <= 0.2 * distance_to:
                asked = time.time()
                inside = any(shape.closed and shape.box.Contains(point) and shape.inside(point, tolerance) for shape in second["shapes"])
                PLACE_TIMES["inside"] += time.time() - asked
                PLACE_TIMES["asked"] += 1
        value = -distance_to if inside else distance_to
        if nearest is None or value < nearest:
            nearest, where = value, point
    return nearest, where


def place(request, session):
    """
    Places the parts as the assembly (or an assembly list built for the request) places them,
    with each part the request swaps for its built model, and measures: every overlap between
    a part it measures (every part, with "measureAll") and any part near it, and each fit the
    request declares (the narrowest gap, or the deepest overlap when it is less than 0).
    """
    started = time.time()
    margin = float(request.get("margin", 0))
    if request.get("assemblyList"):
        given = request["assemblyList"]
        units, tolerance = units_and_tolerance(given)
        doc, said = build_list(given["text"], "assembly", given.get("baseFolder"), units, tolerance, given.get("out"))
    else:
        doc = open_model(request["assembly"])
        said = None
    try:
        tolerance = float(doc.ModelAbsoluteTolerance)
        if margin <= 0:
            margin = Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.ModelUnitSystem) * 1.0
        swaps = dict((os.path.normcase(os.path.realpath(key)), value) for key, value in request.get("swap", {}).items())
        measured = set(os.path.normcase(os.path.realpath(path)) for path in request.get("measure", []))
        # An assembly list that moves or adds parts has every part measured, each against all near it.
        measure_all = bool(request.get("measureAll"))
        cache = {}
        items = []
        for placed in placements_of(doc):
            file = placed["file"]
            real = os.path.normcase(os.path.realpath(file)) if file else ""
            source = swaps.get(real, file)
            label = os.path.basename(file) or placed["block"]
            if source and os.path.exists(source):
                if source not in cache:
                    part = open_model(source)
                    try:
                        scale = Rhino.RhinoMath.UnitScale(part.ModelUnitSystem, doc.ModelUnitSystem)
                        cache[source] = (part, scale)
                    except Exception:
                        part.Dispose()
                        raise
                part, scale = cache[source]
                shapes, _ = shapes_of(part, placed["xform"], scale)
            else:
                shapes = [Shape(None, geometry, "", label, inner) for geometry, inner in block_members(placed["item"])]
            items.append({"label": label, "file": real, "swapped": real in swaps, "shapes": [s for s in shapes if s.usable],
                          "measure": measure_all or real in measured})
        # A part the assembly does not place yet (a new part) goes where it was drawn.
        for path in request.get("add", []):
            part = open_model(path)
            try:
                scale = Rhino.RhinoMath.UnitScale(part.ModelUnitSystem, doc.ModelUnitSystem)
                shapes, _ = shapes_of(part, None, scale)
            finally:
                part.Dispose()
            real = os.path.normcase(os.path.realpath(path))
            items.append({"label": os.path.basename(path), "file": real, "swapped": False, "added": True,
                          "shapes": [s for s in shapes if s.usable], "measure": measure_all or real in measured})
        own, _ = shapes_of(doc, blocks=False)
        own = [shape for shape in own if shape.closed]
        for shape in own:
            items.append({"label": shape.name or shape.layer, "file": "", "swapped": False, "shapes": [shape], "measure": measure_all})

        # A part that is measured, or named in a fit, is meshed finely; any other coarsely.
        fit_files = set()
        for fit in request.get("fits", []):
            fit_files.add(os.path.normcase(os.path.realpath(fit["a"])))
            fit_files.add(os.path.normcase(os.path.realpath(fit["b"])))
        for item in items:
            item["fine"] = item["measure"] or item["file"] in fit_files
            item["spacing"] = margin
            item["box"] = Rhino.Geometry.BoundingBox.Unset
            for shape in item["shapes"]:
                item["box"].Union(shape.box)

        def gap_between(first, second, reach, within=None, most=None):
            """The smallest signed distance between two placed parts, within reach; None when they are farther apart."""
            nearest, where = None, None
            for one, other in ((first, second), (second, first)):
                signed, at = signed_gap(one, other, reach, tolerance, within, most)
                if signed is not None and (nearest is None or signed < nearest):
                    nearest, where = signed, at
            return nearest, where

        def overlap_between(first, second):
            """
            The signed gap of two placed parts for the overlaps: where their surfaces cross,
            measured densely around the crossing lines, where the deepest point is; where they
            do not, coarsely, for the gap.
            """
            lines = Rhino.Geometry.Intersect.Intersection.MeshMeshFast(item_mesh(first, tolerance), item_mesh(second, tolerance))
            if lines:
                crossing = Rhino.Geometry.BoundingBox.Empty
                for line in lines:
                    crossing.Union(line.From)
                    crossing.Union(line.To)
                crossing.Inflate(3 * margin)
                return gap_between(first, second, margin, crossing)
            return gap_between(first, second, margin, None, COARSE_PLACE_SAMPLES)

        PLACE_TIMES.update({"mesh": 0.0, "inside": 0.0, "asked": 0})
        times = {"placed": round(time.time() - started, 1)}
        overlaps = []
        for index, first in enumerate(items):
            for second in items[index + 1:]:
                if not (first["measure"] or second["measure"]):
                    continue
                if not first["box"].IsValid or not second["box"].IsValid or not boxes_near(first["box"], second["box"], margin):
                    continue
                breathe()
                gap, where = overlap_between(first, second)
                if gap is None or gap > margin:
                    continue
                overlaps.append({"a": first["label"], "b": second["label"], "gap": number(gap, 6), "at": point_values(where),
                                 "overlap": bool(gap < -tolerance)})

        times["overlaps"] = round(time.time() - started - times["placed"], 1)
        fits = []
        fit_reach = float(request.get("fitReach", 0)) or 5 * margin
        by_file = {}
        for item in items:
            by_file.setdefault(item["file"], []).append(item)
        for fit in request.get("fits", []):
            first = by_file.get(os.path.normcase(os.path.realpath(fit["a"])), [])
            second = by_file.get(os.path.normcase(os.path.realpath(fit["b"])), [])
            nearest, where = None, None
            for a in first:
                for b in second:
                    gap, at = gap_between(a, b, fit_reach)
                    if gap is not None and (nearest is None or gap < nearest):
                        nearest, where = gap, at
            entry = dict(fit)
            entry.update({"gap": None if nearest is None else number(nearest, 6), "at": point_values(where),
                          "found": bool(first) and bool(second)})
            fits.append(entry)

        reply = {"units": units_of(doc), "tolerance": number(tolerance, 9), "margin": number(margin, 6),
                 "placed": [{"label": item["label"], "file": item["file"], "swapped": item["swapped"], "added": item.get("added", False),
                             "shapes": len(item["shapes"])} for item in items],
                 "overlaps": overlaps, "fits": fits, "assemblyList": said}
        times["fits"] = round(time.time() - started - times["placed"] - times["overlaps"], 1)
        times.update({"meshing": round(PLACE_TIMES["mesh"], 1), "insideTests": round(PLACE_TIMES["inside"], 1), "pointsAsked": PLACE_TIMES["asked"]})
        reply["times"] = times
        for part, _ in cache.values():
            part.Dispose()
    finally:
        doc.Dispose()
    reply["seconds"] = round(time.time() - started, 2)
    return reply


def views(request, session):
    """
    Pictures of a built part beside the part it replaces: both in one model, the part on the
    left and the built model on the right, captured from the views the request names.
    """
    size = session.get("viewSize", [800, 450])
    written = []
    for item in request.get("items", []):
        side = Rhino.RhinoDoc.CreateHeadless(None)
        try:
            built = open_model(item["built"])
            side.ModelUnitSystem = built.ModelUnitSystem
            side.ModelAbsoluteTolerance = built.ModelAbsoluteTolerance
            right, _ = shapes_of(built)
            left = []
            if item.get("part"):
                old = open_model(item["part"])
                scale = Rhino.RhinoMath.UnitScale(old.ModelUnitSystem, built.ModelUnitSystem)
                left, _ = shapes_of(old, scale=scale)
                old.Dispose()
            built.Dispose()
            width = 0.0
            for shape in left + right:
                width = max(width, shape.box.Max.X - shape.box.Min.X)
            shift = Rhino.Geometry.Transform.Translation(width * 1.3, 0, 0)
            for shape in left:
                side.Objects.Add(shape.brep if shape.brep is not None else shape.mesh)
            for shape in right:
                geometry = shape.brep.DuplicateBrep() if shape.brep is not None else shape.mesh.DuplicateMesh()
                if left:
                    geometry.Transform(shift)
                side.Objects.Add(geometry)
            model = os.path.join(item["folder"], item["prefix"] + "-beside.3dm")
            if not side.Write3dmFile(model, Rhino.FileIO.FileWriteOptions()):
                raise RuntimeError("Rhino did not write the model of the views: " + model)
        finally:
            side.Dispose()
        written += capture_views(model, item.get("names", ["perspective", "front"]), item["folder"], item["prefix"], size)
    return {"views": written}


def freeze(request, session):
    """Writes one object of a part alone into a model of its own, where it is, in the part's units."""
    doc = open_model(request["part"])
    try:
        wanted = request.get("object", {})
        found = None
        for item in all_objects(doc):
            if wanted.get("id") and str(item.Id) == wanted["id"]:
                found = item
                break
            if not wanted.get("id") and str(item.Name or "") == wanted.get("name", "") and \
                    layer_path(doc, item.Attributes.LayerIndex).lower() == wanted.get("layer", "").lower():
                found = item
                break
        if found is None:
            raise RuntimeError("the object to freeze was not found in " + request["part"])
        alone = Rhino.RhinoDoc.CreateHeadless(None)
        try:
            alone.ModelUnitSystem = doc.ModelUnitSystem
            alone.ModelAbsoluteTolerance = doc.ModelAbsoluteTolerance
            attributes = Rhino.DocObjects.ObjectAttributes()
            attributes.Name = str(found.Name or "")
            path = layer_path(doc, found.Attributes.LayerIndex)
            if path:
                attributes.LayerIndex = add_layer(alone, path)
            alone.Objects.Add(found.Geometry.Duplicate(), attributes)
            out = request["out"]
            folder = os.path.dirname(out)
            if folder and not os.path.isdir(folder):
                os.makedirs(folder)
            if not alone.Write3dmFile(out, Rhino.FileIO.FileWriteOptions()):
                raise RuntimeError("Rhino did not write the frozen copy: " + out)
        finally:
            alone.Dispose()
        return {"out": out, "box": box_values(tight_box(found.Geometry)), "units": units_of(doc)}
    finally:
        doc.Dispose()


def add_layer(doc, path):
    """The index of a layer path in a model, made when it is not there."""
    parent = System.Guid.Empty
    index = -1
    for name in path.split("::"):
        found = None
        for layer in doc.Layers:
            if not layer.IsDeleted and str(layer.Name) == name and layer.ParentLayerId == parent:
                found = layer
                break
        if found is None:
            layer = Rhino.DocObjects.Layer()
            layer.Name = name
            layer.ParentLayerId = parent
            index = doc.Layers.Add(layer)
            found = doc.Layers.FindIndex(index)
        index = found.Index
        parent = found.Id
    return index


def show(request, session):
    """Opens a model in the window, for the person who looks at it when the run ends, with the notes given."""
    active = Rhino.RhinoDoc.ActiveDoc
    if active is not None:
        active.Modified = False
    Rhino.RhinoApp.RunScript('_-Open "' + request["model"] + '"', False)
    for line in request.get("notes", []):
        Rhino.RhinoApp.WriteLine("List Modeling: " + str(line))
    doc = Rhino.RhinoDoc.ActiveDoc
    return {"shown": doc is not None and same_path(str(doc.Path or ""), request["model"])}


REQUESTS = {
    "survey": survey,
    "build": build,
    "compare": compare,
    "place": place,
    "views": views,
    "freeze": freeze,
    "show": show,
}


def handle(request, session):
    started = time.time()
    kind = request.get("kind", "")
    reply = {"kind": kind, "ok": True, "problem": ""}
    try:
        if kind in REQUESTS:
            reply.update(REQUESTS[kind](request, session))
        elif kind == "note":
            # A line for the person who looks at this window, which stays empty while the
            # models are worked on out of sight.
            Rhino.RhinoApp.WriteLine("List Modeling: " + str(request.get("text", "")))
        elif kind == "stop":
            pass
        else:
            reply["ok"] = False
            reply["problem"] = 'The request kind "%s" is not known.' % kind
    except Exception:
        reply["ok"] = False
        reply["problem"] = traceback.format_exc()
    reply["seconds"] = round(time.time() - started, 1)
    return reply


def main():
    folder = os.environ.get(SESSION_VARIABLE, "")
    try:
        session = read_json(os.path.join(folder, "session.json"))
    except Exception:
        Rhino.RhinoApp.WriteLine("List Modeling: the session of listModeling --resolve could not be read.")
        Rhino.RhinoApp.WriteLine(traceback.format_exc())
        return

    version = load_plugin(session)
    write_json(os.path.join(folder, "ready.json"), {
        "python": sys.version.split()[0],
        "rhino": str(Rhino.RhinoApp.Version),
        "pluginLoaded": version != "",
        "pluginVersion": version,
        "pluginProblem": PLUGIN["problem"],
        "processId": os.getpid(),
    })
    Rhino.RhinoApp.WriteLine(
        "List Modeling: listModeling --resolve works through this Rhino. It opens the models out of sight, "
        "so this window stays empty until the run ends. It changes no part: it writes lists."
    )

    last = None
    count = 1
    while True:
        if not os.path.isdir(folder):
            # The command has ended and taken the mailbox away.
            return
        request_file = os.path.join(folder, "request-%d.json" % count)
        if not os.path.exists(request_file):
            Rhino.RhinoApp.Wait()
            time.sleep(POLL_SECONDS)
            continue
        try:
            request = read_json(request_file)
        except Exception:
            request = {"kind": "unreadable"}
        reply = handle(request, session)
        try:
            write_json(os.path.join(folder, "reply-%d.json" % count), reply)
        except Exception:
            # The command has stopped waiting and taken its folder away.
            return
        count += 1
        if request.get("kind") == "stop":
            last = request
            break

    active = Rhino.RhinoDoc.ActiveDoc
    if active is not None:
        active.Modified = False
    if last.get("close"):
        Rhino.RhinoApp.Exit()
    elif last.get("open"):
        Rhino.RhinoApp.RunScript('_-Open "' + last["open"] + '"', False)


try:
    main()
except Exception:
    try:
        Rhino.RhinoApp.WriteLine(traceback.format_exc())
    except Exception:
        pass
