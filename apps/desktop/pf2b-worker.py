"""Windows-only private desktop for a single PF2B export. No desktop switching."""
import os,sys,uuid,subprocess
from pathlib import Path
import win32service as ws, win32process as wp, win32event as we, win32con as wc
def run(exe, entry, seconds):
    name='Plants3D_'+uuid.uuid4().hex
    desktop=ws.CreateDesktop(name,0,wc.GENERIC_ALL,None)
    startup=wp.STARTUPINFO()
    startup.lpDesktop=name
    startup.dwFlags=wc.STARTF_USESHOWWINDOW
    startup.wShowWindow=wc.SW_HIDE
    args=[str(exe),'--hidden','-no-startup-panel','-immediate-python','--python',str(entry),'--']
    proc,thread,pid,_=wp.CreateProcess(str(exe),subprocess.list2cmdline(args),None,None,False,0,None,str(exe.parent),startup)
    thread.Close()
    try:
        if we.WaitForSingleObject(proc,seconds*1000)==we.WAIT_TIMEOUT:
            raise TimeoutError('PlantFactory did not finish')
        return wp.GetExitCodeProcess(proc)
    finally:
        if we.WaitForSingleObject(proc,0)==we.WAIT_TIMEOUT:
            wp.TerminateProcess(proc,1)
            we.WaitForSingleObject(proc,5000)
        proc.Close()
        desktop.CloseDesktop()

if __name__ == '__main__':
    exe=Path(os.environ.get('PLANTS_3D_PLANTFACTORY', Path(os.environ['ProgramFiles'])/'e-on software/PlantFactory/Application/PlantFactory.exe'))
    if not exe.is_absolute() or not exe.is_file() or exe.name.lower()!='plantfactory.exe':
        sys.exit('PlantFactory.exe missing')
    entry=Path(sys.argv[1]).resolve(strict=True)
    sys.exit(run(exe,entry,300))
