import pytest

from osmium.isin import explain_isin_error, is_valid_isin, normalize_isin


@pytest.mark.parametrize(
    "code",
    [
        "US0378331005",  # Apple
        "FR0000120271",  # TotalEnergies
        "FR0000121014",  # LVMH
        "DE0007164600",  # SAP
        "fr 0000 120271",  # spaces and lower case are tolerated
    ],
)
def test_valid_isins(code):
    assert is_valid_isin(code)
    assert explain_isin_error(code) is None


@pytest.mark.parametrize(
    "code, fragment",
    [
        ("", "obligatoire"),
        ("FR000012027", "12 caractères"),
        ("1R0000120271", "Format attendu"),
        ("FR0000120272", "chiffre de contrôle"),
    ],
)
def test_invalid_isins(code, fragment):
    assert not is_valid_isin(code)
    assert fragment in explain_isin_error(code)


def test_normalize():
    assert normalize_isin(" us 0378331005 ") == "US0378331005"
