import sys, os, re, glob
out = sys.argv[1]
idx = os.path.join(out, "index.html")
s = open(idx).read()
n = s.count('/_next/')
s = s.replace('"/_next/', '"./_next/').replace("'/_next/", "'./_next/").replace('\\"/_next/', '\\"./_next/')
s = s.replace('href="/favicon.ico', 'href="./favicon.ico')
open(idx, "w").write(s)
for f in glob.glob(os.path.join(out, "_next/static/css/*.css")):
    c = open(f).read(); c = c.replace("/_next/static/media/", "../media/"); open(f, "w").write(c)
cnt = 0
for f in glob.glob(os.path.join(out, "_next/static/chunks/**/*.js"), recursive=True):
    c = open(f).read()
    if '"/_next/"' in c:
        c = c.replace('"/_next/"', '"./_next/"'); open(f, "w").write(c); cnt += 1
print("index refs", n, "chunks patched", cnt)
