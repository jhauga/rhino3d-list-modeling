#! python3
# -*- coding: utf-8 -*-
"""
Opens an assembly the way a person does, with a scripted _-Open in the Rhino window, and
reports its block definitions and where each block is placed. tests/resolve/run-sizing.mjs
starts a Rhino of its own with this script before and after the script of a resolve run
rebuilds the parts, to see that the assembly shows the rebuilt parts where they were, with
no "(2)" definitions (U6 of the alpha.3.6.0 plan).

The request is a JSON file whose path is in the environment variable
_LIST_MODELING_OPEN_ASSEMBLY:

    model    the assembly to open
    report   where the result is written
    close    true to end Rhino when the report is written

The report holds "ok", "problem", "definitions" (name, update type, linked file and object
count of each) and "blocks" (the definition name, the placement transform and the box of
each block in the model).

Everything runs inside try, because an error outside one ends in a window that waits for a
person.
"""

import json
import os
import traceback

import Rhino

REQUEST_VARIABLE = "_LIST_MODELING_OPEN_ASSEMBLY"


def read(model, result):
    if not Rhino.RhinoApp.RunScript('_-Open "%s"' % model, False):
        raise RuntimeError("Rhino did not open " + model)
    doc = Rhino.RhinoDoc.ActiveDoc
    if doc is None or not doc.Path or os.path.normcase(os.path.abspath(doc.Path)) != os.path.normcase(os.path.abspath(model)):
        raise RuntimeError("the open model is not " + model)
    for definition in doc.InstanceDefinitions:
        if definition is None or definition.IsDeleted:
            continue
        result["definitions"].append({
            "name": definition.Name,
            "update": str(definition.UpdateType),
            "source": definition.SourceArchive or "",
            "objects": definition.ObjectCount,
        })
    for item in doc.Objects:
        if not isinstance(item, Rhino.DocObjects.InstanceObject):
            continue
        xform = item.InstanceXform
        box = item.Geometry.GetBoundingBox(True)
        result["blocks"].append({
            "definition": item.InstanceDefinition.Name,
            "xform": [round(xform[row, column], 9) for row in range(4) for column in range(4)],
            "min": [box.Min.X, box.Min.Y, box.Min.Z],
            "max": [box.Max.X, box.Max.Y, box.Max.Z],
        })


request = {}
result = {"ok": False, "problem": "", "definitions": [], "blocks": []}
try:
    with open(os.environ[REQUEST_VARIABLE], "r", encoding="utf-8-sig") as handle:
        request = json.load(handle)
    read(request["model"], result)
    result["ok"] = True
except Exception:
    result["problem"] = traceback.format_exc()
try:
    report = request["report"]
    with open(report + ".part", "w", encoding="utf-8") as handle:
        handle.write(json.dumps(result, indent=1))
    os.replace(report + ".part", report)
except Exception:
    Rhino.RhinoApp.WriteLine("The assembly could not be reported.")
if request.get("close"):
    try:
        active = Rhino.RhinoDoc.ActiveDoc
        if active is not None:
            active.Modified = False
        Rhino.RhinoApp.Exit()
    except Exception:
        pass
