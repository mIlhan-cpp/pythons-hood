from discounts import apply_discount


def quote(count):
    subtotal = count * 12
    return apply_discount(subtotal)
