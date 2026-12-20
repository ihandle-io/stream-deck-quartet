"""Rebuild the optional Windows desktop helper with the .NET SDK Roslyn compiler."""
import os,subprocess,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
src=root/'native/windows/win-desktop.cs'
dest=root/'plugins/com.danieltostes.meridian.sdPlugin/win-desktop.exe'
refs='mscorlib System System.Core System.Windows.Forms Microsoft.CSharp WindowsBase UIAutomationClient UIAutomationTypes'.split()
subprocess.run(['dotnet',os.environ['CSC'],'/nologo','/nostdlib+','/deterministic+','/optimize+','/target:exe','/platform:anycpu','/out:'+str(dest)]+['/r:'+str(pathlib.Path(os.environ['NET48'])/(name+'.dll')) for name in refs]+[str(src)],check=True)
