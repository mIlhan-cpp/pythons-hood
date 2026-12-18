from helpers import read_names as load


def eligible_ids(users, minimum=18):
    result = []
    for user in users:
        if user.age >= minimum:
            result.append(user.id)
    return result


def review(records, path):
    # Put the cursor on eligible_ids and click the book icon.
    ids = eligible_ids(records, minimum=21)
    names = load(path)
    return ids, names


def ticket_price(count, unit_price=12):
    subtotal = count * unit_price
    return subtotal - 2


def age_group(age):
    if age < 13:
        return "child"
    elif age < 18:
        return "teen"
    return "adult"


# Explain each call to see the predicted result and examples.
cost = ticket_price(3)
group = age_group(18)
