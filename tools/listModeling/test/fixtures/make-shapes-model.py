# -*- coding: utf-8 -*-
"""
Makes the test model as Rhino saves it, shapes-raw.3dm, and beside it shapes.json with the
numbers Rhino itself gives for every object: the extents and the volume the model reader
is tested against.

The model holds one of each thing the reader has to tell apart: two extrusions, a sphere,
a cone, a torus, a mesh, an open surface, a group, a nested layer, a hidden layer with a
visible child, a hidden object, a curve, a point and a text dot.

It only has to be run again when the model is to change. Rhino runs it, started as:

    Rhino.exe "<an inch template>.3dm" /nosplash /netcore /runscript="-_RunPythonScript <this file>"

Rhino closes itself when the script is done, and shapes-done.txt then holds "ok" or the
error. That file is not needed afterward.

A file saved by Rhino also holds things of the machine it was saved on, such as who edited
it and where its plug-ins are. So shapes-raw.3dm is not kept in the repository. The model
that is kept, shapes.3dm, is made from it with:

    node make-clean-copy.mjs shapes-raw.3dm shapes.3dm
"""

import json
import os
import traceback

import Rhino
import System
import scriptcontext
from Rhino.Geometry import (Box, BoundingBox, Brep, Circle, Cone, Cylinder, Extrusion, Interval,
                            Mesh, MeshType, MeshingParameters, Plane, Point3d, Sphere, Torus,
                            Vector3d, VolumeMassProperties)

OUT = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(OUT, "shapes-raw.3dm")
FACTS = os.path.join(OUT, "shapes.json")
DONE = os.path.join(OUT, "shapes-done.txt")


def add_layer(doc, name, rgb, parent_id=None, visible=True):
    layer = Rhino.DocObjects.Layer()
    layer.Name = name
    layer.Color = System.Drawing.Color.FromArgb(rgb[0], rgb[1], rgb[2])
    if parent_id is not None:
        layer.ParentLayerId = parent_id
    index = doc.Layers.Add(layer)
    if not visible:
        found = doc.Layers[index]
        found.IsVisible = False
    return index


def attributes(layer_index, name):
    result = Rhino.DocObjects.ObjectAttributes()
    result.LayerIndex = layer_index
    result.Name = name
    return result


def box_brep(x0, y0, z0, x1, y1, z1):
    return Box(Plane.WorldXY, Interval(x0, x1), Interval(y0, y1), Interval(z0, z1)).ToBrep()


def main():
    doc = scriptcontext.doc
    facts = {"units": str(doc.ModelUnitSystem), "tolerance": doc.ModelAbsoluteTolerance, "objects": []}

    parts = add_layer(doc, "parts", (255, 0, 0))
    inner = add_layer(doc, "inner", (0, 128, 0), doc.Layers[parts].Id)
    hidden = add_layer(doc, "stock", (128, 128, 128))
    child = add_layer(doc, "child", (0, 0, 255), doc.Layers[hidden].Id)

    ids = []

    def keep(object_id, note):
        ids.append((object_id, note))
        return object_id

    box = Box(Plane.WorldXY, Interval(0, 4), Interval(0, 2), Interval(0, 1))
    keep(doc.Objects.AddExtrusion(Extrusion.CreateBoxExtrusion(box, True), attributes(parts, "box-extrusion")),
         "extrusion box 4 x 2 x 1")

    cylinder = Cylinder(Circle(Plane(Point3d(8, 0, 0), Vector3d.ZAxis), 1.0), 3.0)
    keep(doc.Objects.AddExtrusion(Extrusion.CreateCylinderExtrusion(cylinder, True, True),
                                  attributes(parts, "cylinder-extrusion")),
         "extrusion cylinder r 1 h 3")

    sphere_id = keep(doc.Objects.AddBrep(Sphere(Point3d(0, 6, 1), 1.0).ToBrep(), attributes(parts, "sphere")),
                     "brep sphere r 1")

    cone = Cone(Plane(Point3d(4, 6, 0), Vector3d.ZAxis), 2.0, 1.0)
    cone_id = keep(doc.Objects.AddBrep(cone.ToBrep(True), attributes(parts, "cone")),
                   "brep cone h 2 r 1, apex down")

    torus = Torus(Plane(Point3d(8, 6, 0.5), Vector3d.ZAxis), 1.5, 0.5)
    keep(doc.Objects.AddBrep(Brep.CreateFromRevSurface(torus.ToRevSurface(), False, False),
                             attributes(parts, "torus")),
         "brep torus R 1.5 r 0.5")

    mesh = Mesh.CreateFromBox(BoundingBox(Point3d(12, 0, 0), Point3d(13, 1, 1)), 1, 1, 1)
    keep(doc.Objects.AddMesh(mesh, attributes(parts, "mesh-box")), "mesh box 1 x 1 x 1")

    keep(doc.Objects.AddBrep(box_brep(12, 6, 0, 13, 8, 0.5), attributes(inner, "nested-box")),
         "brep box on parts::inner")

    sheet = Brep.CreateFromCornerPoints(Point3d(16, 0, 0), Point3d(18, 0, 0), Point3d(18, 2, 0),
                                        Point3d(16, 2, 0), doc.ModelAbsoluteTolerance)
    keep(doc.Objects.AddBrep(sheet, attributes(parts, "sheet")), "open brep, one planar face")

    keep(doc.Objects.AddLine(Point3d(0, -4, 0), Point3d(4, -4, 0), attributes(parts, "line")), "curve")
    keep(doc.Objects.AddPoint(Point3d(6, -4, 0), attributes(parts, "point")), "point")
    keep(doc.Objects.AddTextDot("dot", Point3d(8, -4, 0), attributes(parts, "dot")), "text dot")

    keep(doc.Objects.AddBrep(box_brep(20, 0, 0, 21, 1, 1), attributes(hidden, "on-hidden-layer")),
         "brep box on a hidden layer")
    keep(doc.Objects.AddBrep(box_brep(20, 4, 0, 21, 5, 1), attributes(child, "on-child-of-hidden")),
         "brep box on a visible child of a hidden layer")
    hidden_id = keep(doc.Objects.AddBrep(box_brep(24, 0, 0, 25, 1, 1), attributes(parts, "hidden-object")),
                     "hidden brep box on a visible layer")

    group = doc.Groups.Add("pair")
    doc.Groups.AddToGroup(group, sphere_id)
    doc.Groups.AddToGroup(group, cone_id)

    for object_id, note in ids:
        found = doc.Objects.FindId(object_id)
        if found is None:
            facts["objects"].append({"note": note, "missing": True})
            continue
        made = found.CreateMeshes(MeshType.Render, MeshingParameters.Default, False)
        geometry = found.Geometry
        entry = {"note": note, "name": found.Attributes.Name, "type": str(found.ObjectType),
                 "meshes_made": int(made)}
        bounds = geometry.GetBoundingBox(True)
        if bounds.IsValid:
            entry["min"] = [bounds.Min.X, bounds.Min.Y, bounds.Min.Z]
            entry["max"] = [bounds.Max.X, bounds.Max.Y, bounds.Max.Z]
        try:
            mass = VolumeMassProperties.Compute(geometry)
            if mass is not None:
                entry["volume"] = mass.Volume
        except Exception:
            pass
        facts["objects"].append(entry)

    # Hide the layer and the object last, so their meshes exist in the file as well.
    hidden_layer = doc.Layers[hidden]
    hidden_layer.IsVisible = False
    doc.Objects.Hide(hidden_id, True)
    facts["layers"] = []
    for layer in doc.Layers:
        if layer.IsDeleted:
            continue
        facts["layers"].append({"path": layer.FullPath, "is_visible": bool(layer.IsVisible)})

    options = Rhino.FileIO.FileWriteOptions()
    options.IncludeRenderMeshes = True
    facts["written"] = bool(doc.Write3dmFile(MODEL, options))

    handle = open(FACTS, "w")
    try:
        handle.write(json.dumps(facts, indent=1, sort_keys=True))
    finally:
        handle.close()


message = "ok"
try:
    main()
except Exception:
    message = traceback.format_exc()
finally:
    handle = open(DONE, "w")
    handle.write(message)
    handle.close()
    try:
        scriptcontext.doc.Modified = False
    except Exception:
        pass
    Rhino.RhinoApp.Exit(False)
