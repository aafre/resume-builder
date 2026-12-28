import re

_ENTITIES = {
    "amp": "&",
    "lt": "<",
    "gt": ">",
    "quot": '"',
    "#39": "'",
    "nbsp": "\u00a0",
}


def decode_entities(text):
    """Decode only the entities the editor used to save (mirrors tiptapConfig.ts).

    Not html.unescape: that also decodes names without a semicolon, which turns
    a link's ``?a=1&notified=true`` into ``?a=1¬ified=true``.
    """
    return re.sub(r"&(amp|lt|gt|quot|#39|nbsp);", lambda m: _ENTITIES[m.group(1)], text)


def decode_resume_text(item):
    """Decode HTML entities (legacy ``&amp;`` from the editor) in every string."""
    if isinstance(item, str):
        return decode_entities(item)
    if isinstance(item, dict):
        return {k: decode_resume_text(v) for k, v in item.items()}
    if isinstance(item, list):
        return [decode_resume_text(v) for v in item]
    return item
