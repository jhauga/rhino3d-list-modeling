#! python3
# -*- coding: utf-8 -*-
"""
Places a screw in a stand-in part, as a person would between two resolve runs: a closed
cylinder of a 2-56 screw (0.086 in across, 0.25 long) along Y, on a layer "Screws", named
"2-56 screw". tests/run-tests.ps1 starts a Rhino of its own with this script after the
first resolve run of the suite, so the second run finds the screw among what changed.

The request is a JSON file whose path is in the environment variable
_LIST_MODELING_ADD_SCREW:

    model    the part to place the screw in (written in place)
    report   where the result is written: {"ok", "id", "problem"}
    close    true to end Rhino when the report is written

Everything runs inside try, because an error outside one ends in a window that waits for a
person.
"""

import json
import os
import traceback

import Rhino
import Rhino.Geometry as rg
import System

REQUEST_VARIABLE = "_LIST_MODELING_ADD_SCREW"
PLUGIN_ID = "bc495df2-2c09-4174-b7a2-08371188cae7"


def place(model):
    # The List Modeling plugin keeps the list a part holds when it writes the part.
    try:
        Rhino.PlugIns.PlugIn.LoadPlugIn(System.Guid(PLUGIN_ID))
    except Exception:
        pass
    doc = Rhino.RhinoDoc.OpenHeadless(model)
    if doc is None:
        raise RuntimeError("Rhino did not open " + model)
    try:
        box = rg.BoundingBox.Empty
        for item in doc.Objects:
            box.Union(item.Geometry.GetBoundingBox(True))
        layer = Rhino.DocObjects.Layer()
        layer.Name = "Screws"
        index = doc.Layers.Add(layer)
        if index < 0:
            index = doc.Layers.FindByFullPath("Screws", -1)
        # Inside the back of the part, away from the tab at the middle of its top.
        x = box.Min.X + 0.25 * (box.Max.X - box.Min.X)
        z = box.Min.Z + 0.5 * (box.Max.Z - box.Min.Z)
        y = box.Max.Y - 0.3
        shank = rg.Cylinder(rg.Circle(rg.Plane(rg.Point3d(x, y, z), rg.Vector3d.YAxis), 0.043), 0.25).ToBrep(True, True)
        attributes = Rhino.DocObjects.ObjectAttributes()
        attributes.LayerIndex = index
        attributes.Name = "2-56 screw"
        added = doc.Objects.AddBrep(shank, attributes)
        if added == System.Guid.Empty:
            raise RuntimeError("the screw could not be added")
        part = model + ".part.3dm"
        if not doc.Write3dmFile(part, Rhino.FileIO.FileWriteOptions()):
            raise RuntimeError("the part could not be written")
    finally:
        doc.Dispose()
    os.replace(part, model)
    return str(added)


request = {}
result = {"ok": False, "id": "", "problem": ""}
try:
    with open(os.environ[REQUEST_VARIABLE], "r", encoding="utf-8-sig") as handle:
        request = json.load(handle)
    result["id"] = place(request["model"])
    result["ok"] = True
except Exception:
    result["problem"] = traceback.format_exc()
try:
    report = request["report"]
    with open(report + ".part", "w", encoding="utf-8") as handle:
        handle.write(json.dumps(result, indent=1))
    os.replace(report + ".part", report)
except Exception:
    Rhino.RhinoApp.WriteLine("The screw could not be reported.")
if request.get("close"):
    try:
        active = Rhino.RhinoDoc.ActiveDoc
        if active is not None:
            active.Modified = False
        Rhino.RhinoApp.Exit()
    except Exception:
        pass
