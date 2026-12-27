from focus import plan

assert list(plan({"tasks": [["Draft", 25], ["Review", 10]]})) == [
    "09:00 – 09:25  Draft",
    "09:30 – 09:40  Review",
]
try:
    list(plan({"tasks": [["Invalid", -10]]}))
except ValueError:
    pass
else:
    raise AssertionError("Negative duration accepted")
