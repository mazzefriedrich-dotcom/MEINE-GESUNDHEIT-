import sys; sys.path.insert(0,'/tmp/icon')
from clover import clover
from PIL import Image
import os
out=sys.argv[1]; web=sys.argv[2]
dens={'mdpi':48,'hdpi':72,'xhdpi':96,'xxhdpi':144,'xxxhdpi':192}
for d,s in dens.items():
    os.makedirs(f'{out}/mipmap-{d}',exist_ok=True)
    clover(s,0.62).save(f'{out}/mipmap-{d}/ic_launcher.png')
# adaptive foreground (108dp -> 432px xxxhdpi), clover inside safe zone
os.makedirs(f'{out}/drawable-xxxhdpi',exist_ok=True)
clover(432,0.50,bg=False).save(f'{out}/drawable-xxxhdpi/ic_fg.png')
os.makedirs(f'{out}/mipmap-anydpi-v26',exist_ok=True)
open(f'{out}/mipmap-anydpi-v26/ic_launcher.xml','w').write('''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/teal"/>
    <foreground android:drawable="@drawable/ic_fg"/>
    <monochrome android:drawable="@drawable/ic_fg"/>
</adaptive-icon>
''')
# web (maskable: full-bleed square, clover in safe zone)
os.makedirs(web,exist_ok=True)
clover(192,0.56,rounded=False).save(f'{web}/icon-192.png')
clover(512,0.56,rounded=False).save(f'{web}/icon-512.png')
