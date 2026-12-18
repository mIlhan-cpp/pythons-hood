"""A short code review exercise. Explain build_report on the last line."""


def active_customers(rows):
    return [row for row in rows if row["active"]]


def order_total(rows):
    total = 0
    for row in rows:
        total += row["amount"]
    return total


def build_report(rows, output):
    """Save a one-line total for active customers and return that total."""
    if not rows:
        raise ValueError("No rows supplied")
    active = active_customers(rows)
    total = order_total(active)
    output.write_text(str(total), encoding="utf-8")
    return total


def prepare(records, destination):
    return build_report(records, destination)
