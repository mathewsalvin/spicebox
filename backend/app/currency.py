def to_paise(rupees: float) -> int:
    return round(rupees * 100)


def to_rupees(paise: int) -> float:
    return round(paise / 100.0, 2)
