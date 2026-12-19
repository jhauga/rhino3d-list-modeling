#! python3
# -*- coding: utf-8 -*-
"""
Adds a solid to a stand-in part that the part's list does not build, as a person who
finished a part by hand would: a closed box named "Strain Relief" on the layer
"Housing::back-shell", 0.4 by 0.2 by 0.2, standing on the floor of the back shell of the
stand-in housing (x 1.2 to 1.6, y 0.3 to 0.5, z 0.388 to 0.588). It lies inside the box
around the housing, so the assembly places the housing where it did.

With "list" given, the part also carries that list afterwards, as a model does whose list
was run from the Embedded List panel: `listModeling --run` builds a model without one.

tests/run-tests.ps1 starts a Rhino of its own with this script after the stand-in models
are built, so that the coverage build of a resolve run finds an object the part's own list
does not build.

The request is a JSON file whose path is in the environment variable
_LIST_MODELING_ADD_SOLID:

    model    the part to add the solid to (written in place)
    list     optional: a list file the part carries afterwards
    report   where the result is written: {"ok", "id", "embedded", "problem"}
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

REQUEST_VARIABLE = "_LIST_MODELING_ADD_SOLID"
PLUGIN_ID = "bc495df2-2c09-4174-b7a2-08371188cae7"
LAYER = "Housing::back-shell"
NAME = "Strain Relief"
CORNERS = ((1.2, 0.3, 0.388), (1.6, 0.5, 0.588))


def add(model, list_file, result):
    # The List Modeling plugin keeps the list a part holds when it writes the part.
    try:
        Rhino.PlugIns.PlugIn.LoadPlugIn(System.Guid(PLUGIN_ID))
    except Exception:
        pass
    doc = Rhino.RhinoDoc.OpenHeadless(model)
    if doc is None:
        raise RuntimeError("Rhino did not open " + model)
    try:
        if list_file:
            from ListModeling.Core import ListStore

            with open(list_file, "r", encoding="utf-8-sig") as handle:
                text = handle.read().replace("\r\n", "\n")
            ListStore.ReplaceText(doc.RuntimeSerialNumber, text)
            result["embedded"] = len(text.splitlines())
        index = doc.Layers.FindByFullPath(LAYER, -1)
        if index < 0:
            raise RuntimeError("the part has no layer " + LAYER)
        low, high = CORNERS
        box = rg.Box(rg.BoundingBox(rg.Point3d(*low), rg.Point3d(*high))).ToBrep()
        attributes = Rhino.DocObjects.ObjectAttributes()
        attributes.LayerIndex = index
        attributes.Name = NAME
        added = doc.Objects.AddBrep(box, attributes)
        if added == System.Guid.Empty:
            raise RuntimeError("the solid could not be added")
        part = model + ".part.3dm"
        if not doc.Write3dmFile(part, Rhino.FileIO.FileWriteOptions()):
            raise RuntimeError("the part could not be written")
    finally:
        doc.Dispose()
    os.replace(part, model)
    return str(added)


request = {}
result = {"ok": False, "id": "", "embedded": 0, "problem": ""}
try:
    with open(os.environ[REQUEST_VARIABLE], "r", encoding="utf-8-sig") as handle:
        request = json.load(handle)
    result["id"] = add(request["model"], request.get("list"), result)
    result["ok"] = True
except Exception:
    result["problem"] = traceback.format_exc()
try:
    report = request["report"]
    with open(report + ".part", "w", encoding="utf-8") as handle:
        handle.write(json.dumps(result, indent=1))
    os.replace(report + ".part", report)
except Exception:
    Rhino.RhinoApp.WriteLine("The solid could not be reported.")
if request.get("close"):
    try:
        active = Rhino.RhinoDoc.ActiveDoc
        if active is not None:
            active.Modified = False
        Rhino.RhinoApp.Exit()
    except Exception:
        pass
