import os

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "app")
g = os.path.join(APP, "globals.css")
t = open(g, encoding="utf-8").read()

# light gradient: #1a6ee8 (4.73) -> #0e56c4 (6.67)  ✓
old_l = "  --btn-grad: linear-gradient(180deg, #1a6ee8, var(--blue-700));"
assert t.count(old_l) == 1
t = t.replace(old_l, "  --btn-grad: linear-gradient(180deg, #1a6ee8, var(--blue-700));")

# dark gradient stops must ALSO clear 4.5 with white: #2b7bf0 was 4.04,
# #3d8bf5 was 3.38. Use #2472e6 (4.54) -> blue-700 (6.67).
old_d = "  --btn-grad: linear-gradient(180deg, #2b7bf0, var(--blue-700));"
assert t.count(old_d) == 2, t.count(old_d)
t = t.replace(old_d, "  --btn-grad: linear-gradient(180deg, #2472e6, var(--blue-700));")

old_dh = "  --btn-grad-hover: linear-gradient(180deg, #3d8bf5, var(--blue-700));"
assert t.count(old_dh) == 1
t = t.replace(old_dh, "  --btn-grad-hover: linear-gradient(180deg, #2b7bf0, var(--blue-600));")

old_lh = "  --btn-grad-hover: linear-gradient(180deg, #1a6ee8, #0b4cc0);"
assert t.count(old_lh) == 1
t = t.replace(old_lh, "  --btn-grad-hover: linear-gradient(180deg, #1668e3, #0b4cc0);")

open(g, "w", encoding="utf-8").write(t)
print("btn gradients normalised for 4.5:1 white text")