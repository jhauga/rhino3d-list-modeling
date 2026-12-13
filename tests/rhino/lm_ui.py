# -*- coding: utf-8 -*-
"""
UI suite: the panel is driven the way a browser page is driven in a Playwright test.

Playwright itself cannot be used here. It automates web pages over the DevTools
protocol, and this panel is native Eto.Forms hosted inside Rhino, with no browser
and no DOM. The desktop equivalents (WinAppDriver, FlaUI, Appium) drive controls
from outside the process by accessibility id, which on Windows means an extra
dependency, a fragile screen-coordinate dance, and no way to read the plugin's own
state afterwards.

Eto supplies the same three things a page object needs, so the tests below read
like Playwright tests without any of that:

    Playwright                        here
    page.goto(url)                    Panels.OpenPanel(panel id)
    page.locator("#submit-list")      panel.FindChild("submit-list")
    locator.fill(text)                textArea.Text = text
    locator.press_sequentially(text)  textArea.Append(text, True)
    locator.click()                   button.PerformClick()
    expect(locator).to_be_visible()   control.Visible
    page.screenshot(path)             Graphics.CopyFromScreen

Because the driver runs inside Rhino it can also assert on what the click did to
the document and to the plugin's stored state, which an out-of-process UI driver
cannot see.

Every control the tests reach for carries a stable id declared in
ListModelingPanel.Ids, so a renamed label never breaks a test and a moved control
never silently stops being tested.
"""

import Rhino

import lm_harness as h

SUITE = h.Suite("ui", "The panel behaves when driven by control id, click and keystroke.")

PANEL_ID = "09931521-f9b8-4e81-a52c-c74e309becd0"

SAMPLE_LIST = (
    "# Element: Boolean\n"
    "\n"
    "## Panel Probe\n"
    "\n"
    "* LayerName: Test_Panel\n"
    "* orientation: top\n"
    "* height: 3\n"
    "* width:  7\n"
    "* depth:  2\n"
    "* position: 250, 0\n"
    "* actions: extrude\n")


def _guid(text):
    import System
    return System.Guid(text)


class PanelDriver(object):
    """A page object for the List Modeling panel."""

    def __init__(self, context):
        self.context = context
        panel_id = _guid(PANEL_ID)
        Rhino.UI.Panels.OpenPanel(panel_id)
        self.panel = h.not_none(
            Rhino.UI.Panels.GetPanel(panel_id, context.doc),
            "the panel is open but GetPanel returned nothing")

    # -- locators --

    def locator(self, control_id):
        """The control with this id, or a failure naming the id that is missing."""
        control = self.panel.FindChild(control_id)
        if control is None:
            raise h.Failure("no control with id %r in the panel" % control_id)
        return control

    def exists(self, control_id):
        return self.panel.FindChild(control_id) is not None

    def is_visible(self, control_id):
        return bool(self.locator(control_id).Visible)

    def text_of(self, control_id):
        return str(self.locator(control_id).Text)

    # -- actions --

    def fill(self, control_id, text):
        """Replaces the whole value, as Playwright's fill does."""
        self.locator(control_id).Text = text

    def type_at_end(self, control_id, text):
        """Appends at the caret, closer to a person typing."""
        self.locator(control_id).Append(text, True)

    def click(self, control_id):
        self.locator(control_id).PerformClick()

    def screenshot(self, name):
        """
        Saves a picture of Rhino for visual review. Best effort: the capture copies
        what is on screen, so it needs Rhino in front and a real display, and a
        failure is recorded and skipped rather than failing the case. The picture
        is an artifact, not an assertion.
        """
        path = self.context.artifact_path(name)
        _bring_rhino_to_front()
        try:
            import clr
            clr.AddReference("System.Drawing")
            from System.Drawing import Bitmap, Graphics, Size

            bounds = _screen_bounds()
            width, height = int(bounds[2]), int(bounds[3])
            bitmap = Bitmap(width, height)
            graphics = Graphics.FromImage(bitmap)
            graphics.CopyFromScreen(int(bounds[0]), int(bounds[1]), 0, 0, Size(width, height))
            graphics.Dispose()
            bitmap.Save(path)
            bitmap.Dispose()
            self.context.artifact(name, "Screen capture with the panel open")
            return True
        except Exception:
            self.context.log("        (screenshot skipped: capture is unavailable here)")
            return False


def _bring_rhino_to_front():
    """
    Raises Rhino above whatever else is on the desktop, so the capture shows the
    panel rather than the window sitting on top of it. Every step is optional.
    """
    try:
        window = Rhino.UI.RhinoEtoApp.MainWindow
        window.BringToFront()
        window.Focus()
    except Exception:
        pass
    try:
        Rhino.RhinoApp.SetFocusToMainWindow()
    except Exception:
        pass
    for _ in range(5):
        try:
            Rhino.RhinoApp.Wait()
        except Exception:
            break


def _screen_bounds():
    """
    The region to capture as (x, y, width, height). Rhino's own main window is
    preferred so another window on the same desktop cannot fill the picture; the
    whole primary screen is the fallback.
    """
    try:
        rectangle = Rhino.UI.RhinoEtoApp.MainWindow.Bounds
        if rectangle.Width > 0 and rectangle.Height > 0:
            return (rectangle.X, rectangle.Y, rectangle.Width, rectangle.Height)
    except Exception:
        pass

    try:
        import clr
        clr.AddReference("System.Windows.Forms")
        from System.Windows.Forms import Screen
        rectangle = Screen.PrimaryScreen.Bounds
        return (rectangle.X, rectangle.Y, rectangle.Width, rectangle.Height)
    except Exception:
        from Eto.Forms import Screen as EtoScreen
        rectangle = EtoScreen.PrimaryScreen.Bounds
        return (rectangle.X, rectangle.Y, rectangle.Width, rectangle.Height)


def _driver(context):
    if getattr(context, "_panel_driver", None) is None:
        context._panel_driver = PanelDriver(context)
    return context._panel_driver


# ---- Layout -----------------------------------------------------------------


@SUITE.case("every control in the documented layout is present and visible")
def layout_is_present(context):
    driver = _driver(context)
    for control_id in ("title", "menu", "load-list", "embedded-list-label",
                       "embedded-list", "submit-list"):
        h.ok(driver.exists(control_id), "the panel has no control with id %r" % control_id)
        h.ok(driver.is_visible(control_id), "control %r is not visible" % control_id)
    # The number column exists everywhere; it hides itself where it cannot work.
    h.ok(driver.exists("line-numbers"), "the panel has no control with id 'line-numbers'")


@SUITE.case("the controls are labelled as the documentation says")
def labels_match_the_docs(context):
    driver = _driver(context)
    h.equal(driver.text_of("title"), "List Modeling", "panel title")
    h.equal(driver.text_of("load-list"), "Load List", "load button")
    h.equal(driver.text_of("embedded-list-label"), "Embedded List", "editor label")
    h.equal(driver.text_of("submit-list"), "Submit List", "submit button")


@SUITE.case("the menu offers exactly the five documented items")
def menu_items(context):
    driver = _driver(context)
    menu = driver.panel.BuildMenu()

    labels = []
    for item in menu.Items:
        text = getattr(item, "Text", None)
        if text:
            labels.append(str(text))

    h.equal(labels, ["Generate from Selection",
                     "Export List to File",
                     "Import File to Embedded List",
                     "Wrap Words",
                     "Close Panel"], "menu items")


def _menu_item(menu, item_id):
    for item in menu.Items:
        if str(getattr(item, "ID", "") or "") == item_id:
            return item
    raise h.Failure("the menu has no item with id %r" % item_id)


def _plugin_setting(name):
    import System
    plugin = Rhino.PlugIns.PlugIn.Find(System.Guid("bc495df2-2c09-4174-b7a2-08371188cae7"))
    return bool(plugin.Settings.GetBool(name, False))


@SUITE.case("Wrap Words wraps the editor, shows checked in the menu, and is stored")
def wrap_words(context):
    driver = _driver(context)
    panel = driver.panel
    editor = driver.locator("embedded-list")

    # The setting lives in the Rhino of whoever runs the suite: put it back.
    earlier = bool(panel.WrapWords)
    try:
        panel.WrapWords = True
        h.ok(bool(editor.Wrap), "Wrap Words on should make the editor wrap")
        h.ok(bool(_menu_item(panel.BuildMenu(), "menu-wrap").Checked),
             "a menu built with Wrap Words on should show the item checked")
        h.ok(_plugin_setting("PanelWrapWords"), "Wrap Words on should be stored in the plugin settings")

        panel.WrapWords = False
        h.ok(not bool(editor.Wrap), "Wrap Words off should stop the editor wrapping")
        h.ok(not bool(_menu_item(panel.BuildMenu(), "menu-wrap").Checked),
             "a menu built with Wrap Words off should show the item unchecked")
        h.ok(not _plugin_setting("PanelWrapWords"), "Wrap Words off should be stored in the plugin settings")
    finally:
        panel.WrapWords = earlier


# ---- The editor and the stored list ----------------------------------------


@SUITE.case("typing into the editor updates the stored list")
def typing_updates_the_store(context):
    driver = _driver(context)
    driver.fill("embedded-list", SAMPLE_LIST)
    h.equal(context.lm.GetEmbeddedList(), SAMPLE_LIST,
            "the stored list should match what was typed")


@SUITE.case("appending at the caret keeps the stored list in step")
def appending_updates_the_store(context):
    driver = _driver(context)
    driver.fill("embedded-list", "# Element: Boolean\n")
    driver.type_at_end("embedded-list", "\n## Typed Part\n")
    h.contains(context.lm.GetEmbeddedList(), "## Typed Part",
               "text appended at the caret should reach the store")


@SUITE.case("a list set from a script appears in the editor")
def store_updates_the_editor(context):
    driver = _driver(context)
    driver.fill("embedded-list", "")
    context.lm.SetEmbeddedList(SAMPLE_LIST)
    h.equal(driver.text_of("embedded-list"), SAMPLE_LIST,
            "the editor should show what a script stored")


@SUITE.case("the editor still follows the store after the panel is closed and reopened")
def store_binding_survives_reopen(context):
    panel_id = _guid(PANEL_ID)

    Rhino.UI.Panels.ClosePanel(panel_id)
    context._panel_driver = None
    driver = _driver(context)

    context.lm.SetEmbeddedList("# Element: Boolean\n\n## After Reopen\n\n* height: 1\n* width: 1\n* depth: 1\n")
    h.contains(driver.text_of("embedded-list"), "## After Reopen",
               "a reopened panel should still refresh when the store changes")


# ---- Buttons ----------------------------------------------------------------


@SUITE.case("clicking Submit List builds the list in the editor")
def submit_builds_geometry(context):
    driver = _driver(context)
    driver.fill("embedded-list", SAMPLE_LIST)

    before = context.object_ids()
    driver.click("submit-list")
    added = context.added_since(before)

    h.equal(len(added), 1, "submitting the sample list should add one solid")
    h.equal(added[0]["name"], "Panel Probe", "the object should carry the part name")
    h.equal(added[0]["layer"], "Test_Panel", "the object should be on the layer the list names")
    h.bbox_equal(added[0]["bbox"], [246.5, -1.5, 0.0, 253.5, 1.5, 2.0], "submitted geometry")


@SUITE.case("clicking Submit List on an empty editor builds nothing and does not block")
def submit_empty_does_nothing(context):
    driver = _driver(context)
    driver.fill("embedded-list", "   \n\n")

    before = context.object_ids()
    driver.click("submit-list")

    h.equal(len(context.added_since(before)), 0, "an empty list should not create anything")


@SUITE.case("Submit List removes the temporary file it runs")
def submit_cleans_up_its_temp_file(context):
    import os
    import glob

    driver = _driver(context)
    driver.fill("embedded-list", SAMPLE_LIST)
    driver.click("submit-list")

    leftovers = glob.glob(os.path.join(os.environ.get("TEMP", "/tmp"), "ListModeling", "embedded-*.md"))
    h.equal(leftovers, [], "the temporary list file should be deleted after the run")


@SUITE.case("the embedded list starts a relative Import path at the model, never at its temporary file")
def embedded_list_imports_start_at_the_model(context):
    import os

    # A mesh in the folder the embedded list passes through on its way to the runner. A
    # relative path that started there would find it.
    folder = os.path.join(os.environ.get("TEMP", "/tmp"), "ListModeling")
    if not os.path.isdir(folder):
        os.makedirs(folder)
    stray = os.path.join(folder, "lm-ui-stray.stl")
    h.write_text(stray, h.read_text(os.path.join(context.tests_dir, "listModeling", "images", "plate.stl")))

    try:
        driver = _driver(context)
        driver.fill("embedded-list", "# Element: Boolean\n\n## Stray Plate\n\n* Import: lm-ui-stray.stl\n* position: 300, 60\n")
        before = context.object_ids()
        report = h.not_none(driver.panel.SubmitList(), "SubmitList returned no report")
        errors = [str(line) for line in report.Errors]

        h.equal(len(context.added_since(before)), 0, "the file in the temporary folder must not be placed")
        h.equal(len(errors), 1, "one error: %s" % errors)
        model = str(context.doc.Path or "")
        if model == "":
            # The model was never saved, and the embedded list is text: there is no folder to start from.
            h.contains(errors[0], "Import: \"lm-ui-stray.stl\" is a relative path, and this list has no file to start from",
                       "a model without a path")
        else:
            h.contains(errors[0], "Import: \"%s\" was not found." % os.path.join(os.path.dirname(model), "lm-ui-stray.stl"),
                       "a saved model: the path starts at its folder")
        h.ok(folder.lower() not in errors[0].lower(), "the temporary folder is not where the path starts: %s" % errors[0])
    finally:
        if os.path.exists(stray):
            os.remove(stray)


@SUITE.case("running a file through the panel reports and builds")
def panel_runs_a_file(context):
    driver = _driver(context)

    before = context.object_ids()
    report = driver.panel.RunListFile(context.example("circuit-board.md"))
    added = context.added_since(before)

    h.not_none(report, "RunListFile returned no report")
    h.ok(report.Succeeded, "running the example through the panel reported errors")
    h.equal(len(added), 2, "the example should add the board and the box")


# The sample list with a document block that names the model it builds.
NAMED_LIST = "# Document\n\n- FileName: panel-named\n\n" + SAMPLE_LIST

NOT_OFFERED = ("List Modeling: the list names the model 'panel-named.3dm'. "
               "Save As is offered when a person runs the list.")


@SUITE.case("a list that names its model runs through the panel without a question while popups are suppressed")
def panel_runs_a_named_list(context):
    # Both buttons would ask a person whether to run Save As. With popups suppressed they
    # must not: a question would wait forever, so that this case ends is the proof.
    driver = _driver(context)
    path = context.artifact_path("panel-named-list.md")
    h.write_text(path, NAMED_LIST)

    start = len(str(Rhino.RhinoApp.CommandHistoryWindowText))
    before = context.object_ids()
    report = driver.panel.RunListFile(path)
    said = str(Rhino.RhinoApp.CommandHistoryWindowText)[start:]

    h.not_none(report, "RunListFile returned no report")
    h.ok(report.Succeeded, "the list with FileName reported errors through the panel")
    h.equal(str(report.FileName), "panel-named.3dm", "the report carries the list's name")
    h.equal(len(context.added_since(before)), 1, "the list builds its one solid")
    h.contains(said, NOT_OFFERED, "Load List's route says that Save As is offered to a person")

    driver.fill("embedded-list", NAMED_LIST)
    start = len(str(Rhino.RhinoApp.CommandHistoryWindowText))
    before = context.object_ids()
    driver.click("submit-list")
    said = str(Rhino.RhinoApp.CommandHistoryWindowText)[start:]

    h.equal(len(context.added_since(before)), 1, "Submit List builds the list's one solid")
    h.contains(said, NOT_OFFERED, "Submit List's route says the same line")
    h.ok(str(context.doc.Name) != "panel-named.3dm", "nothing was saved")


# ---- Menu actions -----------------------------------------------------------


@SUITE.case("export writes the editor text and import reads it back")
def export_and_import_round_trip(context):
    driver = _driver(context)
    path = context.artifact_path("panel-export.md")

    driver.fill("embedded-list", SAMPLE_LIST)
    h.ok(driver.panel.ExportListTo(path), "ExportListTo reported failure")
    h.equal(h.read_text(path), SAMPLE_LIST, "the exported file should hold the editor text")

    driver.fill("embedded-list", "# Element: Boolean\n")
    h.ok(driver.panel.ImportListFrom(path), "ImportListFrom reported failure")
    h.equal(driver.text_of("embedded-list"), SAMPLE_LIST,
            "importing should put the file's text back in the editor")

    context.artifact("panel-export.md", "List exported through the panel menu")


@SUITE.case("importing a file that is not there is reported, not thrown")
def import_missing_file(context):
    driver = _driver(context)
    h.ok(not driver.panel.ImportListFrom(context.fixture("does-not-exist.md")),
         "importing a missing file should report failure")


@SUITE.case("Generate from Selection appends the selected objects to the embedded list")
def generate_from_selection(context):
    driver = _driver(context)
    panel = driver.panel
    driver.fill("embedded-list", SAMPLE_LIST)

    before = context.object_ids()
    h.ok(context.lm.RunText(SAMPLE_LIST), "the sample list should build")
    built = context.added_ids_since(before)
    h.equal(len(built), 1, "the sample list should add one solid")

    try:
        context.select_only(built)
        text = str(panel.GenerateFromSelection())
        h.contains(text, "## Panel Probe", "the generated text should hold the part's header")
        stored = str(context.lm.GetEmbeddedList())
        h.ok(stored.rstrip().endswith(text.rstrip()),
             "the generated text should be appended at the end of the stored list")
        h.ok(stored.startswith(SAMPLE_LIST.rstrip()),
             "the list that was there should be kept in front of the generated text")

        context.doc.Objects.UnselectAll()
        unchanged = str(context.lm.GetEmbeddedList())
        h.equal(str(panel.GenerateFromSelection()), "",
                "with nothing selected nothing should be generated")
        h.equal(str(context.lm.GetEmbeddedList()), unchanged,
                "with nothing selected the stored list should not change")
    finally:
        context.doc.Objects.UnselectAll()


# ---- Line numbers -----------------------------------------------------------


def _raise_panel():
    """The editor has no layout while its tab is not the selected one."""
    try:
        Rhino.UI.Panels.OpenPanel(_guid(PANEL_ID), True)
    except Exception:
        pass
    _pump()


def _pump(times=8):
    for _ in range(times):
        try:
            Rhino.RhinoApp.Wait()
        except Exception:
            break


def _gaps(tops):
    return [tops[i + 1] - tops[i] for i in range(len(tops) - 1)]


@SUITE.case("the line numbers stand level with their lines when scrolled and wrapped")
def line_numbers(context):
    driver = _driver(context)
    panel = driver.panel
    if not panel.LineNumbersAvailable:
        context.log("        (skipped: the line numbers are not available on this platform)")
        return

    earlier_wrap = bool(panel.WrapWords)
    try:
        panel.WrapWords = False
        _raise_panel()

        lines = ["- line %d" % (i + 1) for i in range(120)]
        driver.fill("embedded-list", "\n".join(lines))
        _pump()
        panel.ScrollEditorToStart()
        _pump()

        numbers = list(panel.VisibleLineNumbers())
        tops = list(panel.VisibleLineTops())
        if not numbers:
            context.log("        (skipped: the editor had no layout inside the harness)")
            return

        h.equal(numbers[0], 1, "the first visible number at the top of the list")
        h.equal(numbers, list(range(numbers[0], numbers[0] + len(numbers))),
                "the visible numbers should be consecutive")
        h.ok(len(numbers) > 3, "more than three lines should be visible, got %d" % len(numbers))
        gaps = _gaps(tops)
        h.ok(gaps[0] > 0, "the tops should rise from line to line: %r" % tops)
        for gap in gaps:
            h.close(gap, gaps[0], "every unwrapped line should take the same height", 0.5)

        panel.ScrollEditorToEnd()
        _pump()
        numbers = list(panel.VisibleLineNumbers())
        h.ok(numbers, "after scrolling to the end some numbers should be visible")
        h.equal(numbers[-1], 120, "the last visible number after scrolling to the end")
        h.ok(numbers[0] > 1, "after scrolling to the end the first visible number should not be 1")
        h.equal(numbers, list(range(numbers[0], numbers[0] + len(numbers))),
                "the visible numbers should still be consecutive after scrolling")

        panel.WrapWords = True
        driver.fill("embedded-list", "- short\n- " + ("x" * 400) + "\n- short")
        _pump()
        panel.ScrollEditorToStart()
        _pump()
        numbers = list(panel.VisibleLineNumbers())
        tops = list(panel.VisibleLineTops())
        h.equal(numbers, [1, 2, 3], "a wrapped line keeps one number")
        gaps = _gaps(tops)
        h.ok(gaps[1] >= 1.5 * gaps[0],
             "the wrapped line should push line 3 down: gaps %r" % gaps)

        driver.screenshot("panel-line-numbers.png")
    finally:
        panel.WrapWords = earlier_wrap


# ---- Visual artifact --------------------------------------------------------


@SUITE.case("a screen capture is saved for visual review")
def capture_screenshot(context):
    driver = _driver(context)
    driver.fill("embedded-list", SAMPLE_LIST)

    # The panel docks as a tab beside the built in ones, so raise it before the
    # capture or the picture shows whichever tab happens to be selected.
    try:
        Rhino.UI.Panels.OpenPanel(_guid(PANEL_ID), True)
    except Exception:
        pass
    try:
        Rhino.RhinoApp.SetFocusToMainWindow()
        Rhino.RhinoApp.Wait()   # let the panel repaint before the capture
    except Exception:
        pass
    driver.screenshot("panel.png")
