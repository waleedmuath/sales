import os, re, shutil, glob
B='/home/user/almarsam'; BUILD=B+'/build'; OUT=B+'/site'
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT+'/assets'); os.makedirs(OUT+'/seed-media')
for app,name in [('Client','client'),('Staff','staff'),('Admin','admin')]:
    d=f'{BUILD}/{app}'
    for f in glob.glob(d+'/assets/*'):
        if os.path.isdir(f): shutil.copytree(f, OUT+'/assets/'+os.path.basename(f), dirs_exist_ok=True)
        else: shutil.copy(f, OUT+'/assets/')
    h=open(d+'/index.html',encoding='utf-8').read()
    h=re.sub(r'<head>', '<head>\n<script src="shim.js"></script>', h, count=1)
    open(f'{OUT}/{name}.html','w',encoding='utf-8').write(h)
for f in ['wm-gold.png','wm-ink.png','poster.jpg','privacy.html','terms.html','icons.svg','favicon.svg']:
    shutil.copy(f'{BUILD}/Client/{f}', OUT)
shutil.copy(B+'/media/almarsam-emblem.png', OUT+'/emblem.png')
for f in os.listdir(B+'/media'): shutil.copy(B+'/media/'+f, OUT+'/seed-media/')
os.makedirs(OUT+'/assets/images/almarsam', exist_ok=True)
for f in glob.glob('/mnt/project-files/assets/almarsam-menu-photos/cutouts/*.webp'): shutil.copy(f, OUT+'/assets/images/almarsam/')
# only the .webp menu pictures (pngs are duplicates)
for f in glob.glob(OUT+'/assets/images/**/*.png', recursive=True):
    if os.path.exists(f[:-4]+'.webp'): os.remove(f)
for f in glob.glob(OUT+'/assets/*.css'):
    s=open(f,encoding='utf-8').read()
    s=re.sub(r'url\(\s*["\']?/media/emblem\.png["\']?\s*\)', 'var(--salas-emblem)', s)
    s=re.sub(r'url\(\s*(["\']?)/(?!/)', r'url(\1../', s)
    open(f,'w',encoding='utf-8').write(s)
shutil.copy(B+'/src/shim.js', OUT); shutil.copy(B+'/src/intro.html', OUT); shutil.copy(B+'/out/salas-server.js', OUT); import time
stamp=str(int(time.time()))
h=open(B+'/src/host.html',encoding='utf-8').read()
h=h.replace("'client.html?","'client.html?v="+stamp+"&").replace("'staff.html#","'staff.html?v="+stamp+"#").replace("'admin.html'","'admin.html?v="+stamp+"'").replace('"intro.html#splash"','"intro.html?v='+stamp+'#splash"').replace('src="salas-server.js"','src="salas-server.js?v='+stamp+'"')
open(OUT+'/index.html','w',encoding='utf-8').write(h)
for name,key in [('customer','client'),('cashier','cashier'),('kitchen','kitchen'),('waiter','waiter'),('owner','owner')]:
    open(OUT+'/'+name+'.html','w',encoding='utf-8').write(h.replace('<script src="salas-server.js','<script>window.SOLO='+repr(key)+'</script>\n<script src="salas-server.js',1))
tot=0;n=0
for r,_,fs in os.walk(OUT):
    for f in fs: tot+=os.path.getsize(os.path.join(r,f)); n+=1
print(n,'files',round(tot/1e6,1),'MB')
