"""Compare literal values in parallel statements, without choosing an authority."""
import re
import unicodedata

MONTH = (r"january|february|march|april|may|june|july|august|september|october|november|december|"
         r"janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre")
MONTH_NUMBER = {name: index % 12 + 1 for index, name in enumerate(MONTH.split("|"))}
AMOUNT = r"[+\-−]?\d+(?:[.,]\d+)*"
CURRENCY = r"euros?|eur|dollars?|usd|gbp|[€$£]"
VALUE = re.compile(
    rf"(?<!\w)(?:(?P<date>(?:(?:{MONTH})\s+\d{{1,2}}|\d{{1,2}}\s+(?:{MONTH}))(?:,?\s+\d{{4}})?|"
    rf"\d{{4}}-\d{{2}}-\d{{2}})|"
    rf"(?P<price>{AMOUNT}\s*(?:{CURRENCY})|[€$£]\s*{AMOUNT})|"
    rf"(?P<mass>{AMOUNT}\s*(?:kg|mg|g|kilograms?|kilogrammes?|grams?|grammes?)))(?!\w)"
)
INTENT = {
    "price": {"cost", "costs", "price", "prix", "cout", "coute", "tarif", "montant"},
    "date": {"when", "date", "quand"},
    "mass": {"weigh", "weighs", "weight", "poids", "pese"},
}
FILLER = {"what", "is", "the", "of", "a", "does", "how", "much", "quel", "quelle", "est",
          "le", "la", "les", "de", "du", "pour", "combien", "for", "to", "on", "en"}

# Keep the subject intact and in order. Only align complete, recognized claims.
NAME = r"(?P<name>[\w-]+(?: [\w-]+){0,3})"
CLAIMS = {
    "price": [
        ("delivery", rf"(?:the )?{NAME} delivery costs #"),
        ("delivery", rf"(?:the )?price of {NAME} delivery is #"),
        ("delivery", rf"(?:la )?livraison {NAME} coute #"),
        ("delivery", rf"(?:le )?prix de la livraison {NAME} est de #"),
    ],
    "mass": [
        ("package", rf"(?:the )?{NAME} (?:package|parcel) weighs #"),
        ("package", rf"(?:the )?weight of (?:the )?{NAME} (?:package|parcel) is #"),
        ("package", rf"(?:le )?colis {NAME} pese #"),
        ("package", rf"(?:le )?poids du colis {NAME} est de #"),
    ],
    "date": [
        ("policy revised", rf"(?:the )?{NAME} policy was revised on #"),
        ("policy revised", rf"(?:la )?politique {NAME} a ete revisee le #"),
    ],
}
SUBJECT_WORDS = {"livraison": "delivery", "colis": "package", "parcel": "package",
                 "politique": "policy", "revisee": "revised"}


def claim_key(kind: str, template: str) -> str:
    for label, pattern in CLAIMS[kind]:
        match = re.fullmatch(pattern, template)
        if match:
            return f"{label} {match['name']} #"
    return template


def normalized(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text.casefold()) if not unicodedata.combining(c))


def value_key(match: re.Match[str]) -> str:
    raw = match.group()
    if match.lastgroup == "date":
        month = re.search(r"[a-z]+", raw)
        if not month:
            return raw
        parts = re.findall(r"\d+", raw)
        year = parts[1] if len(parts) == 2 else "unknown"
        return f"{year}-{MONTH_NUMBER[month.group()]:02d}-{int(parts[0]):02d}"
    number = re.search(AMOUNT, raw)
    if not number:
        return raw
    unit = raw.replace(number.group(), "").strip()
    if unit.startswith("kilogram"):
        unit = "kg"
    elif unit.startswith("gram"):
        unit = "g"
    elif unit in {"€", "euro", "euros"}:
        unit = "eur"
    elif unit == "dollars":
        unit = "dollar"
    return number.group() + unit


def values(text: str) -> set[str]:
    return {value_key(match) for match in VALUE.finditer(normalized(text))}


def differences(question: str, passages: dict[int, str], citations: list[tuple[int, str]]) -> list[tuple[int, str]]:
    # Mask only one value. A different year, route or product stays in the key.
    groups: dict[tuple[str, str], dict[str, tuple[int, str]]] = {}
    anchored: set[tuple[str, str]] = set()
    words = set(re.findall(r"\w+", normalized(question))) - FILLER
    for source, passage in passages.items():
        for sentence in re.split(r"(?<=[.!?])\s+|\n+", passage):
            sentence = sentence.strip()
            if not 1 <= len(sentence) <= 300:
                continue
            text = normalized(sentence)
            for match in VALUE.finditer(text):
                kind = match.lastgroup
                if not kind:
                    continue
                template = " ".join((text[:match.start()] + "#" + text[match.end():]).split()).rstrip(".!?")
                if not re.search(r"[a-z]", template):
                    continue
                context = claim_key(kind, template)
                key = kind, context
                value = value_key(match)
                groups.setdefault(key, {}).setdefault(value, (source, sentence))
                if any(i == source and (quote in sentence or sentence in quote)
                       and value in values(quote) for i, quote in citations):
                    anchored.add(key)
                # Without a model citation, require an explicit question about
                # this value type and at least two matching subject words.
                subject = {SUBJECT_WORDS.get(w, w) for w in words - INTENT[kind] - {"was", "ete"}}
                if (not citations and words & INTENT[kind] and len(subject) >= 2
                        and subject <= set(re.findall(r"\w+", context))):
                    anchored.add(key)
    for key, variants in groups.items():
        if key in anchored and len({i for i, _ in variants.values()}) >= 2:
            return list(variants.values())[:4]
    return []
