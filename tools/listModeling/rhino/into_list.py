#! python3
# -*- coding: utf-8 -*-
"""
Runs inside Rhino for "listModeling --run <list> --into <model.3dm>". It builds one list as a
model's own list, the way pasting it into that model's Embedded List panel would: in the open
document, with the old model's units and tolerance, with the Import paths of the list starting
at the model's folder. It keeps the list as the document's embedded list, saves the document
over the model only when the list built without an error, and writes a report that the
command reads. The command has copied the model into a dated .backup folder beside it first.

Rhino is started with /runscript and -_RunPythonScript, as for run_list.py; the first line of
this file has Rhino run it with Python 3, which reaches the plugin's runner and list store as
resolve_report.py does.

The request is a JSON file. Its path is in the environment variable
_LIST_MODELING_RUN_REQUEST, and it holds:

    list        the full path of the list file
    model       the full path of the model to build into
    baseFolder  the folder the Import paths of the list start at: the model's folder
    like        the model whose units and tolerance the build takes, or null for a new model,
                which takes the units of the list
    report      the full path the report is written to
    close       true to end Rhino when the report is written
    handOver    true to end this Rhino once the model is saved, for the command to open it
                in a plain one

The report has the fields of run_list.py's: done, pluginFound, pluginVersion, ran, summary,
saved, model and problem, and "embedded": whether the list was kept as the model's own.
"""

import json
import os
import traceback

import Rhino
import System

PLUGIN_ID = "bc495df2-2c09-4174-b7a2-08371188cae7"
REQUEST_VARIABLE = "_LIST_MODELING_RUN_REQUEST"

# The command looks for this sentence to tell an old plugin from another problem.
OLD_PLUGIN_PROBLEM = "The List Modeling plugin in Rhino is older than this command."


def read_request():
    with open(os.environ[REQUEST_VARIABLE], "r", encoding="utf-8-sig") as handle:
        return json.load(handle)


def write_report(path, report):
    # Written beside its name and then renamed, so the command never reads half a file.
    part = path + ".part"
    with open(part, "w", encoding="utf-8") as handle:
        handle.write(json.dumps(report, indent=1, sort_keys=True))
    if os.path.exists(path):
        os.remove(path)
    os.rename(part, path)


def build(request, report):
    plugin_id = System.Guid(PLUGIN_ID)
    if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
        Rhino.PlugIns.PlugIn.LoadPlugIn(plugin_id)
    if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
        report["problem"] = "The List Modeling plugin is not installed in Rhino."
        return
    scripting = Rhino.RhinoApp.GetPlugInObject("ListModeling")
    report["pluginFound"] = True
    report["pluginVersion"] = "" if scripting is None else str(scripting.Version)
    if scripting is None or not hasattr(scripting, "SaveModelAs"):
        report["problem"] = OLD_PLUGIN_PROBLEM
        return
    from ListModeling.Core import ListStore
    from ListModeling.Core.Runtime import ListRunner

    doc = Rhino.RhinoDoc.ActiveDoc
    if doc is None:
        report["problem"] = "Rhino has no document to build the list in."
        return

    # The old model's units and tolerance, read without opening it in the window.
    like = request.get("like")
    if like and os.path.exists(like):
        old = Rhino.FileIO.File3dm.Read(like)
        if old is None:
            report["problem"] = "Rhino could not read the model to take its units: " + like
            return
        try:
            doc.ModelUnitSystem = old.Settings.ModelUnitSystem
            doc.ModelAbsoluteTolerance = old.Settings.ModelAbsoluteTolerance
        finally:
            old.Dispose()

    # A popup would wait for a person, and the command would wait for the popup.
    before = bool(scripting.SuppressPopups)
    scripting.SuppressPopups = True
    try:
        run = ListRunner.RunFile(doc, request["list"], request.get("baseFolder") or None)
        report["ran"] = bool(run.Succeeded)
        report["summary"] = str(run.Summary())
    finally:
        scripting.SuppressPopups = before

    # A run with errors built something else than the list describes: the model is not touched.
    if not report["ran"]:
        return
    with open(request["list"], "r", encoding="utf-8-sig") as handle:
        text = handle.read()
    ListStore.ReplaceText(doc.RuntimeSerialNumber, text)
    report["embedded"] = True
    report["saved"] = bool(scripting.SaveModelAs(request["model"]))
    if not report["saved"]:
        report["problem"] = "The model could not be saved."


def main():
    try:
        request = read_request()
    except Exception:
        Rhino.RhinoApp.WriteLine("List Modeling: the request of listModeling --run --into could not be read.")
        Rhino.RhinoApp.WriteLine(traceback.format_exc())
        return

    report = {
        "done": False,
        "pluginFound": False,
        "pluginVersion": "",
        "ran": False,
        "summary": "",
        "saved": False,
        "embedded": False,
        "model": request.get("model", ""),
        "problem": "",
    }
    try:
        build(request, report)
    except Exception:
        report["problem"] = traceback.format_exc()
    report["done"] = True

    try:
        write_report(request["report"], report)
    except Exception:
        Rhino.RhinoApp.WriteLine("List Modeling: the report of this run could not be written.")

    # As run_list.py: a saved model is shown in a plain Rhino the command starts, so this one
    # closes; a model that was not saved stays here, to be seen.
    if request.get("close") or (request.get("handOver") and report["saved"]):
        if not report["saved"]:
            document = Rhino.RhinoDoc.ActiveDoc
            if document is not None:
                document.Modified = False
        Rhino.RhinoApp.Exit()


try:
    main()
except Exception:
    try:
        Rhino.RhinoApp.WriteLine(traceback.format_exc())
    except Exception:
        pass
