"""Build the Liftfolio Import Steps workflow as a binary Shortcuts plist."""

import argparse
import plistlib
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5


def identifier(name):
    return str(uuid5(NAMESPACE_URL, f"liftfolio-import-steps:{name}")).upper()


def attachment(value):
    return {"WFSerializationType": "WFTextTokenAttachment", "Value": value}


def variable(name):
    return attachment({"Type": "Variable", "VariableName": name})


def output(action_name, name):
    return attachment(
        {"Type": "ActionOutput", "OutputUUID": identifier(action_name), "OutputName": name}
    )


def text_token(*parts):
    value = ""
    references = {}
    for part in parts:
        if isinstance(part, str):
            value += part
        else:
            offset = len(value.encode("utf-16-le")) // 2
            references[f"{{{offset}, 1}}"] = part["Value"]
            value += "\ufffc"
    return {
        "WFSerializationType": "WFTextTokenString",
        "Value": {"string": value, "attachmentsByRange": references},
    }


def dictionary(fields=()):
    return {
        "WFSerializationType": "WFDictionaryFieldValue",
        "Value": {
            "WFDictionaryFieldValueItems": [
                {
                    "WFKey": text_token(key),
                    "WFValue": text_token(value),
                    "WFItemType": kind,
                }
                for key, kind, value in fields
            ]
        },
    }


def action(kind, name, **parameters):
    return {
        "WFWorkflowActionIdentifier": f"is.workflow.actions.{kind}",
        "WFWorkflowActionParameters": {"UUID": identifier(name), **parameters},
    }


def grouped(kind, name, mode, **parameters):
    return action(
        kind,
        f"{name}:{mode}",
        GroupingIdentifier=identifier(f"{name}:group"),
        WFControlFlowMode=mode,
        **parameters,
    )


def condition(name, subject, comparison, **parameters):
    return grouped(
        "conditional",
        name,
        0,
        WFInput={"Type": "Variable", "Variable": subject},
        WFCondition=comparison,
        **parameters,
    )


def require_value(name, subject, message):
    return [
        condition(name, subject, 101),
        action("alert", f"{name}:alert", WFAlertActionMessage=message, WFAlertActionCancelButtonShown=False),
        action("exit", f"{name}:exit"),
        grouped("conditional", name, 2),
    ]


def filter_row(property_name, comparison, values, required=False):
    return {
        "Bounded": True,
        "Operator": comparison,
        "Property": property_name,
        "Removable": not required,
        "Values": values,
    }


def step_filter(start, end):
    steps = {"WFSerializationType": "WFStringSubstitutableState", "Value": "Steps"}
    return {
        "WFSerializationType": "WFContentPredicateTableTemplate",
        "Value": {
            "WFActionParameterFilterPrefix": 1,
            "WFContentPredicateBoundedDate": False,
            "WFActionParameterFilterTemplates": [
                filter_row("Type", 4, {"Enumeration": steps}, required=True),
                filter_row("Start Date", 1003, {"Date": start, "AnotherDate": end}),
                filter_row("End Date", 1, {"Date": end}),
            ],
        },
    }


def make_workflow():
    request = output("request", "Dictionary")
    start_text = output("start", "Dictionary Value")
    end_text = output("end", "Dictionary Value")
    start = output("start date", "Dates")
    end = output("end date", "Dates")
    samples = output("samples", "Health Samples")
    item = variable("Repeat Item")
    sources = variable("Source names")
    first_source = output("source name", "Text")
    chosen = output("choose source", "Selected Item")
    compare_source = output("matching source name", "Text")
    total = variable("Workout steps")
    number = output("step value", "Value")

    actions = [
        action(
            "comment",
            "about",
            WFCommentActionText=(
                "Run this shortcut from Liftfolio. It reads only step samples for the requested "
                "workout and copies an editable total back. Health samples and device names stay here."
            ),
        ),
        action("detect.dictionary", "request", WFInput=attachment({"Type": "ExtensionInput"})),
        action("getvalueforkey", "start", WFInput=request, WFDictionaryKey="start"),
        action("getvalueforkey", "end", WFInput=request, WFDictionaryKey="end"),
        action("detect.date", "start date", WFInput=start_text),
        action("detect.date", "end date", WFInput=end_text),
        *require_value("check start", start, "Start the Shortcut from Liftfolio so it receives the workout start time."),
        *require_value("check end", end, "Start the Shortcut from Liftfolio so it receives the workout end time."),
        action(
            "filter.health.quantity",
            "samples",
            WFContentItemFilter=step_filter(start, end),
            WFContentItemLimitEnabled=False,
        ),
        *require_value(
            "check samples",
            samples,
            "No step samples were available for this workout. Check Shortcuts’ access to Steps in Health.",
        ),
        action("dictionary", "empty sources", WFItems=dictionary()),
        action("setvariable", "store source list", WFVariableName="Source names", WFInput=output("empty sources", "Dictionary")),
        grouped("repeat.each", "scan sources", 0, WFInput=samples),
        action("properties.health.quantity", "source", WFContentItemPropertyName="Source", WFInput=item),
        action("gettext", "source name", WFTextActionText=text_token(output("source", "Source"))),
        action("setvalueforkey", "remember source", WFDictionary=sources, WFDictionaryKey=text_token(first_source), WFDictionaryValue=text_token(first_source)),
        action("setvariable", "update source list", WFVariableName="Source names", WFInput=output("remember source", "Dictionary")),
        grouped("repeat.each", "scan sources", 2),
        action("getvalueforkey", "unique sources", WFInput=sources, WFGetDictionaryValueType="All Keys"),
        action(
            "choosefromlist",
            "choose source",
            WFInput=output("unique sources", "Dictionary Value"),
            WFChooseFromListActionPrompt="Choose one source for this workout, such as your iPhone or Apple Watch.",
            WFChooseFromListActionSelectMultiple=False,
        ),
        action("number", "zero", WFNumberActionNumber=0),
        action("setvariable", "start total", WFVariableName="Workout steps", WFInput=output("zero", "Number")),
        grouped("repeat.each", "add steps", 0, WFInput=samples),
        action("properties.health.quantity", "matching source", WFContentItemPropertyName="Source", WFInput=item),
        action("gettext", "matching source name", WFTextActionText=text_token(output("matching source", "Source"))),
        condition("on selected device", compare_source, 4, WFConditionalActionString=text_token(chosen)),
        action("properties.health.quantity", "step value", WFContentItemPropertyName="Value", WFInput=item),
        action("math", "add count", WFInput=total, WFMathOperation="+", WFMathOperand=number),
        action("setvariable", "update total", WFVariableName="Workout steps", WFInput=output("add count", "Calculation Result")),
        grouped("conditional", "on selected device", 2),
        grouped("repeat.each", "add steps", 2),
        action(
            "dictionary",
            "result",
            WFItems=dictionary((("start", 0, start_text), ("end", 0, end_text), ("steps", 3, total))),
        ),
        action("detect.text", "result text", WFInput=output("result", "Dictionary")),
        action("setclipboard", "copy result", WFInput=output("result text", "Text"), WFLocalOnly=True),
        action(
            "alert",
            "done",
            WFAlertActionMessage="Steps copied. Return to Liftfolio and paste the Shortcut result.",
            WFAlertActionCancelButtonShown=False,
        ),
    ]
    return {
        "WFWorkflowName": "Liftfolio Import Steps",
        "WFWorkflowClientVersion": "4018.0.4",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 463140863, "WFWorkflowIconGlyphNumber": 61440},
        "WFWorkflowTypes": [],
        "WFQuickActionSurfaces": [],
        "WFWorkflowHasShortcutInputVariables": True,
        "WFWorkflowInputContentItemClasses": ["WFStringContentItem"],
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowHasOutputFallback": False,
        "WFWorkflowImportQuestions": [],
        "WFWorkflowActions": actions,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="Output path for the unsigned .shortcut file.")
    target = parser.parse_args().output
    with target.open("wb") as destination:
        plistlib.dump(make_workflow(), destination, fmt=plistlib.FMT_BINARY)
