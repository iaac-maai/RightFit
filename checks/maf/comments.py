"""Draft MAF comments, one sentence per flag or unclear, filled from templates (spec section 8).

Values come only from the check results. A language model may rephrase these sentences, never add values.
"""

DOC_NAMES = {"data_sheet": "data sheet", "eu_declaration_of_conformity": "EU declaration of conformity",
             "declaration_of_performance": "declaration of performance", "product_certificate": "product certificate",
             "other_certificate": "another certificate", "selection_report": "selection report",
             "epd": "environmental product declaration",
             "drinking_water_approval": "approval for contact with drinking water"}

# What is wrong, in one sentence. FIXES below says what the contractor sends to close it.
TEMPLATES = {
    "D1.missing": "The {doc} for {item} is not in the package.",
    "D1.published": "The {doc} for {item} is not in the package; the manufacturer publishes it.",
    "D2.no_match": "The declaration of conformity attached for {covers} matches no product in the MAF.",
    "D2.extra": "The declaration of conformity attached for {covers} matches no product in the MAF.",
    "D3.expired": "{file} expired on {date}.",
    "D3.renew": "{file} is valid until {date}, before delivery.",
    "D4.not_found": "The attachment '{label}' listed in the form is not in the package.",
    "D4.type": "The attachment '{label}' ({file}) is in fact {doc}.",
    "V1.below": "The duty point in the data sheet for {item} does not reach the MAF requirement: {got}.",
    "V1.missing": "The data sheet for {item} does not show the duty point the MAF asks for.",
    "V2.below": "The maximum working pressure of {item} ({got}) is below the required {req}.",
    "V2.missing": "The maximum working pressure of {item} is not stated.",
    "V3.outside": "The liquid temperature range of {item} ({got}) does not reach the {req} required.",
    "V3.missing": "The liquid temperature range of {item} is not stated.",
    "H1.missing": "No document approves {item} for contact with drinking water.",
    "H1.ask": "No approval for contact with drinking water (aviz sanitar) names {item}.",
    "E1.hrs": "The heat recovery efficiency of {item} ({got} %) is below the {req} % minimum of "
              "Regulation (EU) 1253/2014.",
    "E1.sfp": "SFPint of {item} ({got}) exceeds SFPint_limit ({req}).",
    "E1.filter": "The filter warning for {item} is not confirmed.",
    "E1.missing": "The {what} of {item} is not stated.",
    "C.CL-01": "The data sheet for {item} does not show the exact model.",
    "C.CL-03": "The MAF does not say where {item} is used.",
    "C.CL-04": "Nothing shows that every component of the BOQ line for {item} is submitted, accessories included.",
    "C.CL-08": "The documents for {item} do not show BMS communication as included in the supply.",
    "C.CL-12": "The electrical data for {item} is incomplete: {missing}.",
    "K1.mismatch": "The DX coil of {item} is selected for {coil}, but {unit} uses {got}.",
    "K1.missing": "The refrigerant of the DX coil of {item} or of {unit} is not stated.",
    "O1.cold": "{item} stands outdoors down to {req} °C, but its {part} works only from {got} °C.",
    "O1.missing": "Where {item} is installed, or the lowest outdoor temperature its parts are rated for, is not stated.",
    "K2.signal": "The controller of {item} sends {coil}, but {unit} takes {got}.",
    "K2.missing": "The control signal between {item} and {unit} is not stated.",
    "K3.pair": "{item} is listed for {got}, not for {unit}.",
    "K3.missing": "Nothing shows that the maker pairs {item} with {unit}.",
    "O2.missing": "The corrosion class (ISO 12944) of the outer casing of {item}, installed outdoors, is not stated.",
    "O2.low": "The outer casing of {item} is {got}; the project asks for at least {req}.",
    "P.rule": "The consultant asks for {item}: {text}.",
    "Q.rule": "The {where} asks for {item}: {text}.",
    "Q.none": "No BOQ position is given for {item}.",
}

# What the contractor sends to close each comment: one document, and the value it must show (idea from Concrete
# Evidence, iaac-maai/AAD_Research_Studio_03, fixes.py; their code is AGPL, so the idea only).
FIXES = {
    "D1.missing": "attach the {doc} that names {item}.",
    "D1.published": "attach {where}, p. {page} ({url}).",
    "D2.no_match": "attach the declarations for {items}.",
    "D2.extra": "check the attachment, or remove it.",
    "D3.expired": "send the current version.",
    "D3.renew": "send the renewed version at delivery.",
    "D4.not_found": "attach '{label}'.",
    "D4.type": "attach the document the form announces.",
    "V1.below": "send a selection whose duty point reaches the MAF requirement.",
    "V1.missing": "send the pump curve or selection with the duty point marked: {req}.",
    "V2.below": "send a model rated for at least {req}, or the page that shows it.",
    "V2.missing": "send the data sheet page that states it; the project asks for at least {req}.",
    "V3.outside": "send a model rated for {req}, or the page that shows it.",
    "V3.missing": "send the data sheet page that states it; the project needs {req}.",
    "H1.missing": "attach the approval (aviz sanitar) that names {item}.",
    "H1.ask": "confirm whether it needs one and, if so, attach it.",
    "E1.hrs": "send a selection with at least {req} % heat recovery.",
    "E1.sfp": "send a selection with SFPint at most {req}.",
    "E1.filter": "send the data sheet page that shows the filter warning.",
    "E1.missing": "send the data sheet page that states it.",
    "C.CL-01": "mark the model offered on the data sheet and send it again.",
    "C.CL-03": "write on the form where it is used.",
    "C.CL-04": "list on the form the BOQ position and each of its components, with their data sheets.",
    "C.CL-08": "send the offer or the order code that shows the communication module for the project's "
               "protocol in the supply.",
    "C.CL-12": "send the data sheet page that states the {missing}.",
    "K1.mismatch": "send the coil selection for {got}, or an outdoor unit on {coil}, so that both use the same "
                   "refrigerant.",
    "K1.missing": "send the pages that state the refrigerant of both.",
    "O1.cold": "show how the {part} is protected or housed, or send one rated for {req} °C.",
    "O1.missing": "state on the form where it stands and send the pages with the temperature limits of its parts.",
    "K2.signal": "send the interface that joins the two, or a kit that takes {coil}.",
    "K2.missing": "send the pages that state the signal each side sends and takes.",
    "K3.pair": "send a kit the maker pairs with {unit}, with the maker's table that shows it.",
    "K3.missing": "send the maker's table that pairs them.",
    "O2.missing": "send the page that states it.",
    "O2.low": "send a casing of at least {req}, or the page that shows it.",
    "P.rule": "send the page or the offer that shows it.",
    "Q.rule": "show it in the submittal, with its page.",
    "Q.none": "write on the form the BOQ position it answers.",
}

# A short heading for each comment, so a list of findings can be read at a glance.
TITLES = {
    "D1.missing": "No {doc}", "D1.published": "No {doc}",
    "D2.no_match": "Declaration names other products", "D2.extra": "Declaration names other products",
    "D3.expired": "Certificate has expired", "D3.renew": "Certificate runs out before delivery",
    "D4.not_found": "Listed attachment is missing", "D4.type": "Attachment is not what the form says",
    "V1.below": "Duty point not reached", "V1.missing": "Duty point not shown",
    "V2.below": "Working pressure too low", "V2.missing": "Working pressure not stated",
    "V3.outside": "Liquid temperature outside the project range", "V3.missing": "Liquid temperature range not stated",
    "H1.missing": "No approval for drinking water", "H1.ask": "Drinking water approval: needed?",
    "E1.hrs": "Heat recovery below the minimum", "E1.sfp": "SFPint above the limit",
    "E1.filter": "Filter warning not confirmed", "E1.missing": "{What} not stated",
    "C.CL-01": "Exact model not marked on the data sheet", "C.CL-03": "Where it is used is not stated",
    "C.CL-04": "BOQ components not confirmed", "C.CL-08": "BMS not shown as included",
    "K1.mismatch": "Refrigerant differs: {coil} coil, {got} outdoor unit", "K1.missing": "Refrigerant not stated",
    "O1.cold": "{Part} not rated for the outdoor cold", "O1.missing": "Outdoor installation not stated",
    "K2.signal": "Control signal not accepted by the kit", "K2.missing": "Control signal not stated",
    "K3.pair": "DX kit not listed for the outdoor unit", "K3.missing": "Kit and outdoor unit pairing not shown",
    "O2.missing": "Casing corrosion class not stated", "O2.low": "Casing corrosion class too low",
    "P.rule": "Consultant's rule: {text}",
    "Q.rule": "BOQ asks: {text}", "Q.none": "No BOQ line found", "Q.unread": "BOQ line not read yet",
    "C.CL-12": "{Missing} not stated",
}


def readable(params):
    """The values of a check result in the words a sentence needs: 'starting_method' becomes 'starting method'."""
    out = dict(params)
    if "doc_type" in out:
        out["doc"] = DOC_NAMES.get(out["doc_type"], out["doc_type"])
    if "missing" in out:
        out["missing"] = out["missing"].replace("_", " ")
        out["Missing"] = out["missing"].capitalize()
    if "part" in out:
        out["Part"] = str(out["part"]).capitalize()
    if "what" in out:
        out["What"] = str(out["what"]).capitalize()
    return out


def open_verdict(r):
    """True when a result needs a comment: a result unclear only because nobody verified it counts as what it would be."""
    return (r["would_be"] if r["result"] == "unclear" else r["result"]) in ("flag", "unclear")


def title(r):
    """The short heading of one check result, or None when it has no comment to head."""
    template = TITLES.get(r["code"])
    if not template or not open_verdict(r):
        return None
    text = template.format(**readable(r["params"]))
    return f"{text} (to confirm: close to the limit)" if r["params"].get("close") else text


def comment(r):
    """The draft comment for one check result, or None when it needs none.

    What is wrong, the pages where it shows, and what the contractor sends to close it.
    A result that is unclear only because nobody verified its values yet is commented as what it would be:
    the reviewer verifies before sending, and a would-be pass needs no comment.
    """
    template = TEMPLATES.get(r["code"])
    if not open_verdict(r) or not template:
        return None
    params = readable(r["params"])
    text = template.format(**params)
    if r["params"].get("close"):   # checks.READ_MARGIN: a reading too close to the limit to decide
        text += f" The value as read is less than {r['params']['close']} short of the limit; please confirm it on the data sheet."
    pages = [s for s in r.get("sources", []) if ", p. " in s]   # a page to open, not only a file name
    if pages:
        text += f" See {'; '.join(pages)}."
    return f"{text} To close: {FIXES[r['code']].format(**params)}"
