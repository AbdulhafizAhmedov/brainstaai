import re

# Read hello.svg
hello_svg = open('frontend/public/assets/hello.svg').read()

# Hello word path exact d
d_hello = re.search(r'd="([^"]+)"', hello_svg).group(1)

# In hello.svg:
# <g transform="matrix(1.087,0,0,1.087,-21.135,-19.235)" id="i1">
#   <g id="i2" transform="matrix(1,0,0,1,252,245.918)">
#     <path ... />
#   </g>
# </g>

print("Found hello path length:", len(d_hello))
