# -*- coding: utf-8 -*-
"""
Runs inside Rhino for "listModeling --run". It builds one list in the open document,
saves the model under its name and writes a report that the command reads.

Rhino is started with /runscript, which is given the command -_RunPythonScript and the
full path of this file. The path stands in doubled double quotes, the form Rhino reads
when a path holds a space. (The command line is not written out here: its quotes would
end this text early.)

The request is a JSON file. Its path is in the environment variable
_LIST_MODELING_RUN_REQUEST, and it holds:

    list    the full path of the list file
    model   the full path the model is saved under
    report  the full path the report is written to
    close   true to end Rhino when the report is written

The report is a JSON file with these fields:

    done           true once this script has finished its part
    pluginFound    false when the List Modeling plugin is not installed in Rhino
    pluginVersion  the version of the plugin that was found
    ran            true when the list ran without an error
    summary        what the plugin says about the run
    saved          true when the model was saved under its name
    model          the full path of the model
    problem        what went wrong, in words; empty when nothing did

This runs under IronPython 2.7, which is what _RunPythonScript uses, so the file is plain
ASCII and every value that goes into the report is made a Python value first: the json
module cannot write .NET values.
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
    handle = open(os.environ[REQUEST_VARIABLE], "r")
    try:
        text = handle.read()
    finally:
        handle.close()
    # A byte order mark at the start is not part of the JSON.
    if text.startswith("\xef\xbb\xbf"):
        text = text[3:]
    return json.loads(text)


def write_report(path, report):
    # Written beside its name and then renamed, so the command never reads half a file.
    part = path + ".part"
    handle = open(part, "w")
    try:
        handle.write(json.dumps(report, indent=1, sort_keys=True))
    finally:
        handle.close()
    if os.path.exists(path):
        os.remove(path)
    os.rename(part, path)


def script_object():
    """The plugin's scripting object, or None when the plugin is not installed."""
    plugin_id = System.Guid(PLUGIN_ID)
    if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
        Rhino.PlugIns.PlugIn.LoadPlugIn(plugin_id)
    if Rhino.PlugIns.PlugIn.Find(plugin_id) is None:
        return None
    return Rhino.RhinoApp.GetPlugInObject("ListModeling")


def build(request, report):
    plugin = script_object()
    if plugin is None:
        report["problem"] = "The List Modeling plugin is not installed in Rhino."
        return
    report["pluginFound"] = True
    report["pluginVersion"] = str(plugin.Version)
    if not hasattr(plugin, "SaveModelAs"):
        report["problem"] = OLD_PLUGIN_PROBLEM
        return

    # A popup would wait for a person, and the command would wait for the popup.
    before = bool(plugin.SuppressPopups)
    plugin.SuppressPopups = True
    try:
        report["ran"] = bool(plugin.RunFile(request["list"]))
        report["summary"] = str(plugin.LastSummary)
    finally:
        plugin.SuppressPopups = before

    # A run with errors built something else than the list describes, so it is not saved.
    if report["ran"]:
        report["saved"] = bool(plugin.SaveModelAs(request["model"]))
        if not report["saved"]:
            report["problem"] = "The model could not be saved."


def main():
    try:
        request = read_request()
    except Exception:
        # Without a request there is no report to write to. Rhino's command line is all
        # that is left to say it on.
        Rhino.RhinoApp.WriteLine("List Modeling: the request of listModeling --run could not be read.")
        Rhino.RhinoApp.WriteLine(traceback.format_exc())
        return

    report = {
        "done": False,
        "pluginFound": False,
        "pluginVersion": "",
        "ran": False,
        "summary": "",
        "saved": False,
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
        # The command has stopped waiting and taken its folder away.
        Rhino.RhinoApp.WriteLine("List Modeling: the report of this run could not be written.")

    # With handOver a saved model is shown in a plain Rhino the command starts, so this one,
    # which was started with this script, closes. A model that was not saved stays here,
    # to be seen.
    if request.get("close") or (request.get("handOver") and report["saved"]):
        # A Rhino with unsaved changes does not close. This Rhino and its document were
        # made for this call, so what was not saved is not kept.
        if not report["saved"]:
            document = Rhino.RhinoDoc.ActiveDoc
            if document is not None:
                document.Modified = False
        Rhino.RhinoApp.Exit()


main()
