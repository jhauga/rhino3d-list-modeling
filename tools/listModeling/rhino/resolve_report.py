#! python3
# -*- coding: utf-8 -*-
"""
Runs inside Rhino for "listModeling --resolve". It stays in one Rhino for a whole run and
answers the requests the command leaves in a folder, the mailbox.

Rhino is started with /runscript, which is given the command -_RunPythonScript and the
full path of this file. The first line makes Rhino 8 run it under Python 3. Only
RhinoCommon is used. The List Modeling plugin is not needed; when it is installed it is
loaded first, so that the list a model holds is still in the model after it is written.

The mailbox is named by the environment variable _LIST_MODELING_RESOLVE_SESSION. In it:

    session.json       written by the command before Rhino starts:
                         root      the folder a run may write in
                         stamp     the date in the names of backups, as MM-DD-YY
                         viewSize  the width and height of a captured view
                         pluginId  the id of the List Modeling plugin
    ready.json         written here once this script is running
    request-<n>.json   written by the command, one at a time, from 1
    reply-<n>.json     written here, one for each request

Every file is written beside its name and then renamed, so a file that is there is whole.
The folder is looked into five times a second. The loop ends with a request "stop", or
when the folder is gone because the command has ended.

Requests, by their "kind":

    survey   describes an assembly and some of its parts, and captures views
    entry    runs the script of one entry of a report, checks what it did, and writes the
             models it changed, each after a backup
    note     writes a line in Rhino's command line, for the person who looks at the window
    stop     ends the loop, and closes Rhino or opens the assembly in it

Every reply has "kind", "ok", "problem" and "seconds". "ok" is false only when this script
itself failed; "problem" then holds the traceback. Every request is handled inside try,
because an error outside one ends in a window that waits for a person.

Models are opened with no window (headless), so the document a person sees is never one
of them. A view can only be captured of the document in the window, so for a capture a
model is opened there, and a new empty document takes its place afterwards.
"""

import hashlib
import json
import linecache
import math
import os
import re
import shutil
import sys
import time
import traceback

import Rhino
import System

SESSION_VARIABLE = "_LIST_MODELING_RESOLVE_SESSION"
POLL_SECONDS = 0.2

# More objects than this are not all listed: the largest are.
MOST_OBJECTS = 60
# A part with more closed solids than this gets no total volume: it takes too long.
MOST_SOLIDS_FOR_VOLUME = 60
# The groups of round faces that are listed for one object.
MOST_ROUNDS = 12

# Commands that save, open or leave a model, or run other scripts. The run does the first
# three itself, after its checks and a backup.
FILE_COMMANDS = (
    "save", "saveas", "savesmall", "saveastemplate", "incrementalsave", "export", "exportwithorigin",
    "open", "new", "import", "insert", "revert", "exit", "worksession",
    "runscript", "runpythonscript", "loadscript", "readcommandfile", "scripteditor", "editpythonscript",
)

IMPORT_DESCRIPTION = "List Modeling import: "
PLAIN_FILE_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 ._-]*$")

# close_opening and iso_thread, which the context offers, live beside this file. Rhino puts
# the folder of a script it runs first on sys.path; it is put there again in case it did not.
# An import that fails here would end in a window that waits for a person, so it is caught,
# and the two context calls say what went wrong when a script asks for them.
SHAPES_PROBLEM = ""
# No __pycache__ folder beside the tool's files.
sys.dont_write_bytecode = True
try:
    if "__file__" in globals():
        _here = os.path.dirname(os.path.abspath(__file__))
        if _here not in sys.path:
            sys.path.insert(0, _here)
    import resolve_shapes
except Exception:
    resolve_shapes = None
    SHAPES_PROBLEM = traceback.format_exc().strip().splitlines()[-1]

# The commands of the plug-ins that do not ship with Rhino, by their English name in lower
# case. A plug-in command may open a window that waits for a person, so a script may not run
# one. Read once, when a script first runs a command.
_PLUGIN_COMMANDS = None


def plugin_commands():
    """The English names, in lower case, of the commands of every installed plug-in that does
    not ship with Rhino, each with the name of its plug-in. A plug-in that is installed but not
    loaded is listed too."""
    global _PLUGIN_COMMANDS
    if _PLUGIN_COMMANDS is None:
        found = {}
        PlugIn = Rhino.PlugIns.PlugIn
        try:
            for item in PlugIn.GetInstalledPlugIns():
                try:
                    info = PlugIn.GetPlugInInfo(item.Key)
                    if info is None or info.ShipsWithRhino:
                        continue
                    for name in PlugIn.GetEnglishCommandNames(item.Key) or []:
                        found[str(name).lower()] = str(item.Value)
                except Exception:
                    continue
        except Exception:
            pass
        _PLUGIN_COMMANDS = found
    return _PLUGIN_COMMANDS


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


def backup_path(path, stamp):
    """Where the copy of a model goes before the model is replaced. A name that is taken is never reused."""
    folder = os.path.join(os.path.dirname(path), ".backup")
    name, ending = os.path.splitext(os.path.basename(path))
    candidate = os.path.join(folder, "%s-%s%s" % (name, stamp, ending))
    count = 2
    while os.path.exists(candidate):
        candidate = os.path.join(folder, "%s-%s-%d%s" % (name, stamp, count, ending))
        count += 1
    return candidate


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


def loosest_edge(geometry):
    """How far Rhino itself says an edge of a solid may be off the faces it joins: the largest over its edges."""
    if not isinstance(geometry, Rhino.Geometry.Brep):
        return 0.0
    loosest = 0.0
    for edge in geometry.Edges:
        if edge.Tolerance > loosest:
            loosest = float(edge.Tolerance)
    return loosest


def data_print(geometry):
    """A number that changes when the shape does, also when its box and its counts stay as they were."""
    try:
        return int(geometry.DataCRC(0))
    except Exception:
        return 0


def state_of(doc):
    """What is compared before and after a script: counts, the box around everything, and a print of every object."""
    count = 0
    solids = 0
    union = Rhino.Geometry.BoundingBox.Unset
    prints = {}
    loose = {}
    closed = []
    for item in all_objects(doc):
        geometry = item.Geometry
        box = tight_box(geometry)
        if box.IsValid:
            union.Union(box)
        count += 1
        solid = is_closed(geometry)
        if solid:
            solids += 1
            closed.append(geometry)
        facts = [kind_of(geometry), solid, box_values(box), int(item.Attributes.LayerIndex), str(item.Name or ""), bool(item.IsHidden)]
        if isinstance(geometry, Rhino.Geometry.Brep):
            facts += [int(geometry.Faces.Count), int(geometry.Edges.Count), data_print(geometry)]
            loose[str(item.Id)] = loosest_edge(geometry)
        elif isinstance(geometry, Rhino.Geometry.Mesh):
            facts += [int(geometry.Vertices.Count), int(geometry.Faces.Count), data_print(geometry)]
        elif isinstance(geometry, Rhino.Geometry.InstanceReferenceGeometry):
            facts += [str(geometry.ParentIdefId), xform_rows(geometry.Xform)]
        else:
            facts += [data_print(geometry)]
        prints[str(item.Id)] = json.dumps(facts, sort_keys=True)
    volume = None
    if 0 < len(closed) <= MOST_SOLIDS_FOR_VOLUME:
        total = 0.0
        for geometry in closed:
            one = volume_of(geometry)
            if one is None:
                total = None
                break
            total += one
        volume = None if total is None else number(total, 9)
    links = sorted("%s|%s" % (str(definition.Name), str(definition.SourceArchive or "")) for definition in linked_definitions(doc))
    digest = hashlib.sha1(json.dumps([sorted(prints.items()), links], sort_keys=True).encode("utf-8")).hexdigest()
    return {
        "objects": count,
        "solids": solids,
        "box": box_values(union),
        "volume": volume,
        "units": units_of(doc),
        "print": digest,
        "prints": prints,
        "loose": loose,
    }


def shown_state(state):
    return {key: state[key] for key in ("objects", "solids", "box", "volume", "units")}


def linked_definitions(doc):
    linked = []
    for definition in doc.InstanceDefinitions.GetList(True):
        if definition is None or definition.IsReference:
            continue
        kind = definition.UpdateType
        if kind == Rhino.DocObjects.InstanceDefinitionUpdateType.Linked or kind == Rhino.DocObjects.InstanceDefinitionUpdateType.LinkedAndEmbedded:
            linked.append(definition)
    return linked


def instances_of(doc, definition_index):
    return [item for item in all_objects(doc) if isinstance(item, Rhino.DocObjects.InstanceObject) and item.InstanceDefinition is not None and item.InstanceDefinition.Index == definition_index]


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


# ---- survey -----------------------------------------------------------------------------------


def survey(request, session):
    reply = {"assembly": None, "parts": {}, "views": [], "viewProblem": ""}
    times = {}

    started = time.time()
    doc = Rhino.RhinoDoc.OpenHeadless(request["assembly"])
    if doc is None:
        raise RuntimeError("Rhino did not open the assembly: " + request["assembly"])
    try:
        reply["assembly"] = describe_assembly(doc)
    finally:
        doc.Dispose()
    times["assembly"] = round(time.time() - started, 1)

    started = time.time()
    for path in request.get("parts", []):
        part = Rhino.RhinoDoc.OpenHeadless(path)
        if part is None:
            reply["parts"][path] = {"problem": "Rhino did not open it"}
            continue
        try:
            reply["parts"][path] = inventory(part)
        finally:
            part.Dispose()
    times["parts"] = round(time.time() - started, 1)

    views = request.get("views")
    if views:
        started = time.time()
        size = session.get("viewSize", [800, 450])
        try:
            reply["views"] += capture_views(request["assembly"], ["perspective", "top", "front", "right"], views["folder"], "assembly", size)
            if views.get("master"):
                reply["views"] += capture_views(views["master"], ["perspective", "front"], views["folder"], "master", size)
        except Exception:
            # A survey without pictures is still a survey: the numbers are what a script is written from.
            reply["viewProblem"] = traceback.format_exc()
        times["views"] = round(time.time() - started, 1)
    reply["times"] = times
    return reply


# ---- one entry ----------------------------------------------------------------------------------


class Cannot(Exception):
    """Raised by context.cannot: the script gives up. With final, the entry cannot be done at
    all (a part or an object it names is missing) and no other try is made; without it, the
    run may ask once more for a script that takes another way."""

    def __init__(self, reason, final=False):
        Exception.__init__(self, reason)
        self.final = bool(final)


class Refused(Exception):
    """Raised when a script asks for something an entry may not do."""


class EntryRun(object):
    """The models of one try of one entry. They are opened when they are first asked for."""

    def __init__(self, request, session):
        self.request = request
        self.session = session
        self.root = session["root"]
        self.parts = request.get("parts", [])
        self.new_part_folder = request.get("newPartFolder") or os.path.dirname(request["master"])
        self.docs = {}       # by real path: { doc, path, before, mayChange, new }
        self.new_parts = []  # paths, in the order they were made
        self.actions = []
        self.said = []
        self.hand_steps = []
        self.fewer_solids = False
        self.assembly_path = request["assembly"]
        self.master_path = request["master"]

    # -- opening --

    def key(self, path):
        return os.path.normcase(os.path.realpath(path))

    def open(self, path, may_change):
        key = self.key(path)
        if key in self.docs:
            return self.docs[key]["doc"]
        doc = Rhino.RhinoDoc.OpenHeadless(path)
        if doc is None:
            raise Refused("Rhino did not open " + path)
        self.docs[key] = {"doc": doc, "path": path, "before": state_of(doc), "mayChange": may_change, "new": False}
        return doc

    def close(self):
        for entry in self.docs.values():
            try:
                entry["doc"].Dispose()
            except Exception:
                pass
        self.docs = {}

    def path_of(self, name, for_change):
        """The file a script means by a name: a part of the entry, by file name or by path."""
        written = str(name).replace("/", os.sep).replace("\\", os.sep)
        lower = written.lower()
        matches = []
        for part in self.parts:
            path = part["path"]
            if os.path.basename(path).lower() == lower or path.lower() == lower or path.lower().endswith(os.sep + lower):
                matches.append(part)
        if len(matches) > 1:
            raise Refused("%s is the name of more than one part of this entry. Give more of its path." % name)
        if len(matches) == 1:
            return matches[0]
        for path in self.new_parts:
            if os.path.basename(path).lower() == lower:
                return {"path": path, "mayChange": True}
        if not for_change:
            for folder in (os.path.dirname(self.master_path), os.path.dirname(self.assembly_path), self.root):
                candidate = os.path.join(folder, written)
                if os.path.isfile(candidate) and candidate.lower().endswith(".3dm"):
                    return {"path": candidate, "mayChange": False}
            # A file the assembly links, wherever it lies.
            for definition in linked_definitions(self.open(self.assembly_path, True)):
                source = str(definition.SourceArchive or "")
                if os.path.basename(source).lower() == lower and os.path.isfile(source):
                    return {"path": source, "mayChange": False}
        return None

    # -- what the script reaches through the context --

    def part(self, name):
        found = self.path_of(name, True)
        if found is None:
            raise Refused("%s is not a part of this entry. A script changes the master and the parts the entry names; context.look(name) opens another model to read." % name)
        if not found.get("mayChange"):
            raise Refused("%s is not a part this entry may change. Use context.look(name) to read it." % name)
        if not is_inside(found["path"], self.root):
            raise Refused("%s lies outside the folder of the report, where a run changes nothing. Use context.look(name) to read it." % name)
        return self.open(found["path"], True)

    def look(self, name):
        found = self.path_of(name, False)
        if found is None:
            raise Refused("%s was not found among the parts of this entry, beside the master, beside the assembly or in the folder of the report." % name)
        key = self.key(found["path"])
        if key in self.docs:
            return self.docs[key]["doc"]
        return self.open(found["path"], False)

    def new_part(self, file_name):
        name = str(file_name).strip()
        if not name.lower().endswith(".3dm"):
            name += ".3dm"
        if not PLAIN_FILE_NAME.match(name):
            raise Refused("%s is no plain file name. A new part gets a name of letters, digits, spaces, dots, hyphens and underscores, without a folder." % file_name)
        path = os.path.join(self.new_part_folder, name)
        if os.path.exists(path) or self.key(path) in self.docs:
            raise Refused("%s exists already beside the master. A new part needs a name that is free." % name)
        if not is_inside(path, self.root):
            raise Refused("%s would lie outside the folder of the report." % name)
        doc = Rhino.RhinoDoc.CreateHeadless(None)
        assembly = self.open(self.assembly_path, True)
        doc.ModelUnitSystem = assembly.ModelUnitSystem
        doc.ModelAbsoluteTolerance = assembly.ModelAbsoluteTolerance
        self.docs[self.key(path)] = {"doc": doc, "path": path, "before": state_of(doc), "mayChange": True, "new": True}
        self.new_parts.append(path)
        return doc

    def file_for_assembly(self, name):
        """The model a script wants in the assembly: a part of the entry, a new part, or a model of the folder."""
        found = self.path_of(name, False)
        if found is None:
            raise Refused("%s was not found, so it cannot be put into the assembly." % name)
        path = found["path"]
        # A model that is there already is judged now. A new part is written by this Rhino later.
        if os.path.isfile(path):
            version = Rhino.FileIO.File3dm.ReadArchiveVersion(path)
            if version <= 0 or version > Rhino.RhinoApp.ExeVersion * 10:
                raise Refused("%s cannot be linked by this Rhino: its archive version is %d." % (os.path.basename(path), version))
        return path

    def placements(self, name):
        found = self.path_of(name, False)
        if found is None:
            raise Refused("%s was not found among the parts of this entry." % name)
        assembly = self.open(self.assembly_path, True)
        xforms = []
        for definition in linked_definitions(assembly):
            if same_path(str(definition.SourceArchive or ""), found["path"]):
                xforms += [Rhino.Geometry.Transform(item.InstanceXform) for item in instances_of(assembly, definition.Index)]
        return xforms

    def owns(self, doc):
        return any(entry["doc"] is doc or entry["doc"].RuntimeSerialNumber == doc.RuntimeSerialNumber for entry in self.docs.values())


class Context(object):
    """What a script gets as its one argument."""

    def __init__(self, run):
        self._run = run

    @property
    def master(self):
        return self._run.open(self._run.master_path, True)

    @property
    def assembly(self):
        return self._run.open(self._run.assembly_path, True)

    def part(self, name):
        return self._run.part(name)

    def look(self, name):
        return self._run.look(name)

    def new_part(self, file_name):
        return self._run.new_part(file_name)

    def placement(self, name):
        found = self._run.placements(name)
        if not found:
            raise Refused("%s is not placed in the assembly." % name)
        return found[0]

    def placements(self, name):
        return self._run.placements(name)

    def place(self, name, transform, layer=None, label=None):
        self._run.actions.append({
            "kind": "place",
            "file": self._run.file_for_assembly(name),
            "name": str(name),
            "xform": Rhino.Geometry.Transform(transform),
            "layer": None if layer is None else str(layer),
            "label": None if label is None else str(label),
        })

    def replace(self, old_name, new_name, adjust=None, layer=None, label=None):
        old = self._run.path_of(old_name, False)
        if old is None:
            raise Refused("%s was not found among the parts of this entry." % old_name)
        if not self._run.placements(old_name):
            raise Refused("%s is not placed in the assembly, so nothing can take its place." % old_name)
        self._run.actions.append({
            "kind": "replace",
            "old": old["path"],
            "oldName": str(old_name),
            "file": self._run.file_for_assembly(new_name),
            "name": str(new_name),
            "adjust": None if adjust is None else Rhino.Geometry.Transform(adjust),
            "layer": None if layer is None else str(layer),
            "label": None if label is None else str(label),
        })

    def command(self, doc, macro):
        text = str(macro).strip()
        if not (text.startswith("-") or text.startswith("_-")):
            raise Refused('The command "%s" is not written with a dash. Only a command that asks at the command line can run with nobody there, such as "_-BooleanDifference".' % text)
        written = re.split(r"[\s(]", text, 1)[0].lstrip("_-!")
        word = written.lower()
        if word in plugin_commands():
            raise Refused(
                "%s comes from a plug-in. A resolve run does not run plug-in commands, which may open a window "
                "that nobody answers. Do it with RhinoCommon, or leave it with context.hand_step." % written
            )
        if word in FILE_COMMANDS:
            raise Refused("The command %s saves, opens or leaves a model, or runs another script. A script changes the documents it is given; the run saves them." % word)
        if not self._run.owns(doc):
            raise Refused("context.command takes a document of this entry: context.master, context.part(name), a new part or context.assembly.")
        return bool(Rhino.RhinoApp.RunScript(doc.RuntimeSerialNumber, text, False))

    def objects(self, doc):
        """Every object of a document, the hidden and the locked ones too."""
        return all_objects(doc)

    def layer_of(self, doc, item):
        """The full path of the layer an object is on, such as "Housing::front-shell"."""
        return layer_path(doc, item.Attributes.LayerIndex)

    def layer(self, doc, path):
        """The index of a layer by its full path. A layer that is not there is made."""
        if not self._run.owns(doc):
            raise Refused("context.layer takes a document of this entry.")
        return find_or_add_layer(doc, str(path))

    def say(self, text, fewer_solids=False):
        self._run.said.append(str(text))
        if fewer_solids:
            self._run.fewer_solids = True

    def hand_step(self, text):
        self._run.hand_steps.append(str(text))

    def cannot(self, reason, final=False):
        """Gives up: nothing this script did is written. final=True when nothing else can work,
        such as a part or an object the entry names that is missing; without it the run may ask
        once more for a script that takes another way."""
        raise Cannot(str(reason), final)

    def close_opening(self, brep, tolerance, removed=None):
        """Closes the openings of a solid whose faces were taken out: brep holds the faces that
        are kept, removed the faces taken out that a feature had notched (a curved one is made
        again from its own surface). Gives back one valid closed solid, or None, and says which
        way closed each opening."""
        if resolve_shapes is None:
            raise Refused("context.close_opening is not available in this run: " + SHAPES_PROBLEM)
        return resolve_shapes.close_opening(brep, tolerance, removed, self.say)

    def thread(self, start, end, diameter, pitch, inside=False, clearance=None, tolerance=None):
        """An ISO metric thread (60-degree flanks) as one closed solid from start to end: the
        outside of a bolt, or with inside=True the cutter of a threaded hole. clearance is the
        diametral clearance this part takes, by default 0.3 mm in the master's units; tolerance
        is the master's by default. The numbers are in the units of the document it goes in."""
        if resolve_shapes is None:
            raise Refused("context.thread is not available in this run: " + SHAPES_PROBLEM)
        doc = self.master
        if tolerance is None:
            tolerance = float(doc.ModelAbsoluteTolerance)
        if clearance is None:
            clearance = 0.3 * Rhino.RhinoMath.UnitScale(Rhino.UnitSystem.Millimeters, doc.ModelUnitSystem)
        return resolve_shapes.iso_thread(start, end, diameter, pitch, inside, clearance, tolerance)

    def units(self, doc):
        return units_of(doc)

    def tolerance(self, doc):
        return float(doc.ModelAbsoluteTolerance)


def script_trace(name):
    """The traceback of a failed script: its own lines and the error, without the lines of this file."""
    kind, value, trace = sys.exc_info()
    frames = [frame for frame in traceback.extract_tb(trace) if frame.filename == name]
    lines = ["Traceback (most recent call last):"] if frames else []
    for frame in frames:
        lines.append('  File "%s", line %s, in %s' % (name, frame.lineno, frame.name))
        if frame.line:
            lines.append("    " + frame.line.strip())
    lines += [line.rstrip("\n") for line in traceback.format_exception_only(kind, value)]
    return "\n".join(lines)


def find_or_add_layer(doc, path):
    """The index of a layer by its full path, such as "Assembly::Switch". Missing levels are made."""
    index = doc.Layers.FindByFullPath(path, -1)
    if index >= 0:
        return index
    parent = System.Guid.Empty
    so_far = ""
    for name in [piece.strip() for piece in path.split("::") if piece.strip()]:
        so_far = name if so_far == "" else so_far + "::" + name
        index = doc.Layers.FindByFullPath(so_far, -1)
        if index < 0:
            layer = Rhino.DocObjects.Layer()
            layer.Name = name
            if parent != System.Guid.Empty:
                layer.ParentLayerId = parent
            index = doc.Layers.Add(layer)
        parent = doc.Layers.FindIndex(index).Id
    return index


def definition_for(doc, file):
    """The linked block of a file in an assembly. It is made when the assembly has none."""
    for definition in linked_definitions(doc):
        if same_path(str(definition.SourceArchive or ""), file):
            return definition.Index
    version = Rhino.FileIO.File3dm.ReadArchiveVersion(file)
    if version <= 0 or version > Rhino.RhinoApp.ExeVersion * 10:
        raise Refused("%s cannot be linked: its archive version is %d." % (os.path.basename(file), version))
    name = os.path.basename(file)
    taken = set(str(definition.Name).lower() for definition in doc.InstanceDefinitions.GetList(True) if definition is not None)
    count = 2
    while name.lower() in taken:
        name = "%s (%d)" % (os.path.basename(file), count)
        count += 1
    relative = os.path.relpath(file, os.path.dirname(str(doc.Path))) if doc.Path else os.path.basename(file)
    description = IMPORT_DESCRIPTION + relative.replace("\\", "/")
    empty = System.Collections.Generic.List[Rhino.Geometry.GeometryBase]()
    index = doc.InstanceDefinitions.Add(name, description, Rhino.Geometry.Point3d.Origin, empty)
    if index < 0:
        raise Refused("Rhino refused a block for %s." % os.path.basename(file))
    reference = Rhino.FileIO.FileReference.CreateFromFullAndRelativePaths(file, relative)
    if not doc.InstanceDefinitions.ModifySourceArchive(index, reference, Rhino.DocObjects.InstanceDefinitionUpdateType.Linked, True):
        doc.InstanceDefinitions.Delete(index, True, True)
        raise Refused("%s could not be read as a linked block." % os.path.basename(file))
    return index


def carry_out(run, assembly, reply):
    """The places and swaps a script asked for, once the parts are written."""
    for action in run.actions:
        index = definition_for(assembly, action["file"])
        if action["kind"] == "place":
            attributes = Rhino.DocObjects.ObjectAttributes()
            if action["layer"]:
                attributes.LayerIndex = find_or_add_layer(assembly, action["layer"])
            if action["label"]:
                attributes.Name = action["label"]
            added = assembly.Objects.AddInstanceObject(index, action["xform"], attributes)
            if added == System.Guid.Empty:
                raise Refused("%s could not be placed in the assembly." % action["name"])
            reply["placed"].append({"part": action["file"], "layer": action["layer"] or layer_path(assembly, attributes.LayerIndex)})
            continue

        swapped = 0
        emptied = []
        for definition in linked_definitions(assembly):
            if not same_path(str(definition.SourceArchive or ""), action["old"]):
                continue
            for item in instances_of(assembly, definition.Index):
                xform = item.InstanceXform if action["adjust"] is None else item.InstanceXform * action["adjust"]
                attributes = item.Attributes.Duplicate()
                if action["layer"]:
                    attributes.LayerIndex = find_or_add_layer(assembly, action["layer"])
                # The name of what was there says nothing about what is there now.
                attributes.Name = action["label"] if action["label"] else os.path.splitext(os.path.basename(action["file"]))[0]
                added = assembly.Objects.AddInstanceObject(index, xform, attributes)
                if added == System.Guid.Empty:
                    raise Refused("%s could not be placed where %s was." % (action["name"], action["oldName"]))
                assembly.Objects.Delete(item.Id, True)
                swapped += 1
            emptied.append(definition.Index)
        if swapped == 0:
            raise Refused("%s is not placed in the assembly, so nothing could take its place." % action["oldName"])
        # A block that is placed nowhere any more would keep its file linked for nothing.
        for old_index in emptied:
            if old_index != index and not instances_of(assembly, old_index):
                assembly.InstanceDefinitions.Delete(old_index, True, True)
        reply["replaced"].append({"old": action["old"], "new": action["file"], "count": swapped})


def check_try(run):
    """What is wrong with what a script left behind, in words. An empty list is a good try."""
    failed = []
    changed = False
    for entry in run.docs.values():
        doc = entry["doc"]
        name = os.path.basename(entry["path"])
        after = state_of(doc)
        entry["after"] = after
        entry["changed"] = after["print"] != entry["before"]["print"]
        if entry["new"]:
            if after["objects"] == 0:
                failed.append("The new part %s is empty." % name)
            changed = True
            continue
        if not entry["changed"]:
            continue
        changed = True
        if not entry["mayChange"]:
            failed.append("%s was opened to read and was changed. This entry may not change it." % name)
            continue
        before = entry["before"]
        if after["units"] != before["units"]:
            failed.append("%s was in %s and is now in %s. A part keeps its units." % (name, before["units"], after["units"]))
        if after["solids"] < before["solids"] and not run.fewer_solids:
            failed.append(
                "%s had %d closed solids and now has %d. A solid that is no longer closed is a mistake. "
                "When fewer solids are meant, because two were joined or one was taken out, say so: context.say(text, fewer_solids=True)."
                % (name, before["solids"], after["solids"])
            )
        # Only what the script made or changed is judged: what was there before is its owner's.
        for item in all_objects(doc):
            if after["prints"].get(str(item.Id)) == before["prints"].get(str(item.Id)):
                continue
            geometry = item.Geometry
            if geometry is None or not geometry.IsValid:
                failed.append("%s: the object %s (%s) is not valid." % (name, str(item.Id), kind_of(geometry)))
                continue
            # Rhino calls a solid valid while an edge of it hangs loose, as long as the edge
            # says how loose it is. That happens where a face was moved beside a round one.
            tolerance = float(doc.ModelAbsoluteTolerance)
            loosest = after["loose"].get(str(item.Id), 0.0)
            if loosest > 2.0 * max(tolerance, before["loose"].get(str(item.Id), 0.0)):
                failed.append(
                    "%s: an edge of %s is up to %s %s off the faces it joins, and the tolerance of the part is %s. "
                    "A face that was moved has bent a round face beside it. Make this change another way: "
                    "scale the solid, or join a new solid on or cut one away."
                    % (name, ("\"%s\"" % item.Name) if item.Name else "the object %s" % str(item.Id), number(loosest), units_of(doc), number(tolerance))
                )
    if not changed and not run.actions and not run.hand_steps:
        failed.append("The script changed nothing and left no step for a person.")
    return failed


def locked(path):
    return os.path.exists(path + ".rhl")


def write_models(run, reply):
    """Writes what changed: each part beside its name first, then a backup and the swap, then the assembly."""
    stamp = run.session.get("stamp", time.strftime("%m-%d-%y"))
    assembly_key = run.key(run.assembly_path)
    assembly_entry = run.docs.get(assembly_key)
    parts = [entry for key, entry in run.docs.items() if key != assembly_key and entry["mayChange"] and (entry["new"] or entry["changed"])]
    replaced = [entry["path"] for entry in parts if not entry["new"]]
    # The assembly is written when it changed, when a part it links was replaced, or when a script placed something.
    links_one = assembly_entry is not None and any(
        same_path(str(definition.SourceArchive or ""), path) for definition in linked_definitions(assembly_entry["doc"]) for path in replaced
    )
    assembly_touched = assembly_entry is not None and (assembly_entry["changed"] or bool(run.actions) or links_one)

    targets = [entry["path"] for entry in parts] + ([run.assembly_path] if assembly_touched else [])
    in_the_way = []
    for path in targets:
        if not is_inside(path, run.root):
            in_the_way.append("%s lies outside the folder of the report, where a run changes nothing." % path)
        elif locked(path):
            in_the_way.append("%s is open in Rhino (%s.rhl is beside it). Close it in Rhino first." % (path, path))
    if in_the_way:
        return in_the_way

    # 1. Every part beside its name. Nothing is replaced before all of them are there.
    beside = []
    try:
        for entry in parts:
            temporary = entry["path"][:-4] + ".resolving.3dm"
            if os.path.exists(temporary):
                os.remove(temporary)
            if not entry["doc"].Write3dmFile(temporary, Rhino.FileIO.FileWriteOptions()) or not os.path.isfile(temporary):
                raise RuntimeError("Rhino did not write " + entry["path"])
            beside.append((entry, temporary))
    except Exception:
        for _, temporary in beside:
            if os.path.exists(temporary):
                os.remove(temporary)
        raise

    # 2. A backup of each part that was there, then the swap.
    for entry, temporary in beside:
        backup = ""
        if not entry["new"]:
            backup = backup_path(entry["path"], stamp)
            os.makedirs(os.path.dirname(backup), exist_ok=True)
            shutil.copy2(entry["path"], backup)
        os.replace(temporary, entry["path"])
        reply["written"].append({"path": entry["path"], "backup": backup})
        if entry["new"]:
            reply["newParts"].append(entry["path"])

    # 3. The assembly: its blocks of the parts that were replaced are read anew, then what the script asked for.
    if assembly_touched:
        assembly = assembly_entry["doc"]
        for definition in linked_definitions(assembly):
            source = str(definition.SourceArchive or "")
            if any(same_path(source, path) for path in replaced):
                updated = assembly.InstanceDefinitions.UpdateLinkedInstanceDefinition(definition.Index, source, True, True)
                reply["updated"].append({"block": str(definition.Name), "ok": bool(updated)})
        carry_out(run, assembly, reply)

        temporary = run.assembly_path[:-4] + ".resolving.3dm"
        if os.path.exists(temporary):
            os.remove(temporary)
        if not assembly.Write3dmFile(temporary, Rhino.FileIO.FileWriteOptions()) or not os.path.isfile(temporary):
            raise RuntimeError("Rhino did not write " + run.assembly_path)
        backup = backup_path(run.assembly_path, stamp)
        os.makedirs(os.path.dirname(backup), exist_ok=True)
        shutil.copy2(run.assembly_path, backup)
        assembly_after = state_of(assembly)
        assembly_entry["after"] = assembly_after
        assembly_entry["changed"] = True
        os.replace(temporary, run.assembly_path)
        reply["written"].append({"path": run.assembly_path, "backup": backup})
    return []


def run_entry(request, session):
    reply = {
        "entry": request.get("entry"),
        "outcome": "failed",
        "reason": "",
        "error": "",
        "said": [],
        "handSteps": [],
        "checks": [],
        "changes": {},
        "written": [],
        "newParts": [],
        "placed": [],
        "replaced": [],
        "updated": [],
        "modified": {},
        "final": False,
    }
    script = request["script"]
    name = os.path.basename(script)
    run = EntryRun(request, session)
    try:
        with open(script, "r", encoding="utf-8-sig") as handle:
            code = handle.read()
        context = Context(run)
        # The master and the assembly are opened before the script runs, so their state before is known.
        run.open(run.master_path, True)
        run.open(run.assembly_path, True)

        try:
            # With its lines known under its name, a traceback of the script shows the line that failed.
            linecache.cache[name] = (len(code), None, code.splitlines(True), name)
            namespace = {"__name__": "resolve_script", "Rhino": Rhino, "System": System, "math": math}
            exec(compile(code, name, "exec"), namespace)
            resolve = namespace.get("resolve")
            if not callable(resolve):
                reply["reason"] = "The script defines no function resolve(context)."
                reply["checks"].append(reply["reason"])
                return reply
            resolve(context)
        except Cannot as stop:
            reply["outcome"] = "cannot"
            reply["reason"] = str(stop)
            reply["final"] = stop.final
            return reply
        except Refused as refused:
            reply["reason"] = str(refused)
            reply["error"] = script_trace(name)
            reply["checks"].append(str(refused))
            return reply
        except Exception:
            reply["error"] = script_trace(name)
            reply["reason"] = "The script raised an error."
            return reply
        finally:
            reply["said"] = list(run.said)
            reply["handSteps"] = list(run.hand_steps)

        failed = check_try(run)
        for entry in run.docs.values():
            reply["modified"][entry["path"]] = bool(entry["doc"].Modified)
        if not failed:
            try:
                failed = write_models(run, reply)
            except Exception as error:
                # What was replaced before this stays replaced, and the reply says which files those are.
                failed = ["Writing the models did not work: %s" % str(error).strip().splitlines()[-1]]
                reply["error"] = traceback.format_exc()
        for entry in run.docs.values():
            if entry.get("changed") or entry["new"]:
                reply["changes"][entry["path"]] = {
                    "before": shown_state(entry["before"]),
                    "after": shown_state(entry.get("after", entry["before"])),
                    "new": entry["new"],
                }
        if failed:
            reply["checks"] = failed
            reply["reason"] = failed[0]
            return reply
        reply["outcome"] = "done"
        return reply
    finally:
        run.close()


# ---- the mailbox ------------------------------------------------------------------------------------


def load_plugin(session):
    """Loads the List Modeling plugin when it is installed. Returns its version, or an empty text."""
    try:
        plugin_id = System.Guid(session.get("pluginId", ""))
        if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
            Rhino.PlugIns.PlugIn.LoadPlugIn(plugin_id)
        if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
            return ""
        scripting = Rhino.RhinoApp.GetPlugInObject("ListModeling")
        return "" if scripting is None else str(scripting.Version)
    except Exception:
        return ""


def handle(request, session):
    started = time.time()
    kind = request.get("kind", "")
    reply = {"kind": kind, "ok": True, "problem": ""}
    try:
        if kind == "survey":
            reply.update(survey(request, session))
        elif kind == "entry":
            reply.update(run_entry(request, session))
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
        "processId": os.getpid(),
    })
    Rhino.RhinoApp.WriteLine(
        "List Modeling: listModeling --resolve works through this Rhino. It opens the models out of sight, "
        "so this window stays empty until the run ends and shows the assembly."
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
