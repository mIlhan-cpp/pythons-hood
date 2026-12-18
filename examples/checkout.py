from pricing import quote as calculate


def checkout(count):
    total = calculate(count)
    return total


# Put your cursor on checkout here and press the Explain shortcut.
amount = checkout(3)
