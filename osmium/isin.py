"""ISIN (ISO 6166) validation.

An ISIN has 12 characters:
    - 2-letter country code (e.g. FR, US)
    - 9 alphanumeric characters (national security identifier)
    - 1 check digit, computed with the Luhn algorithm on the digit
      expansion of the first 11 characters (A=10, B=11, ..., Z=35).
"""

from __future__ import annotations

import re

_ISIN_PATTERN = re.compile(r"^[A-Z]{2}[A-Z0-9]{9}[0-9]$")


def normalize_isin(value: str) -> str:
    """Upper-case the code and strip spaces, so 'fr 0000 120271' is accepted."""
    return re.sub(r"\s+", "", value or "").upper()


def isin_check_digit(payload: str) -> int:
    """Return the check digit for the first 11 characters of an ISIN."""
    digits = "".join(str(int(ch, 36)) for ch in payload)
    total = 0
    # Walk from the right: the rightmost payload digit is doubled,
    # because the check digit will be appended after it.
    for position, char in enumerate(reversed(digits)):
        digit = int(char)
        if position % 2 == 0:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return (10 - total % 10) % 10


def is_valid_isin(value: str) -> bool:
    """True when the code has a valid ISIN format and check digit."""
    code = normalize_isin(value)
    if not _ISIN_PATTERN.match(code):
        return False
    return isin_check_digit(code[:11]) == int(code[11])


def explain_isin_error(value: str) -> str | None:
    """Return a user-facing (French) error message, or None if the ISIN is valid."""
    code = normalize_isin(value)
    if not code:
        return "Le code ISIN est obligatoire."
    if len(code) != 12:
        return f"Un code ISIN compte 12 caractères ({len(code)} saisis)."
    if not _ISIN_PATTERN.match(code):
        return "Format attendu : 2 lettres (pays), 9 caractères alphanumériques, 1 chiffre."
    if isin_check_digit(code[:11]) != int(code[11]):
        return "Le chiffre de contrôle ne correspond pas : vérifiez le code ISIN."
    return None
