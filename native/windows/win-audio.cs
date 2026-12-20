// Meridian Core Audio bridge. Build for .NET Framework 4.8, AnyCPU.
// All COM acquisition, queries and release run on the same MTA thread.
using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class DeviceEnumerator {}

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flow, uint mask, out IntPtr list);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, uint context, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object value);
}
// COM methods before each used slot must stay in the Windows SDK vtable order.
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr sink);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr sink);
    [PreserveSig] int GetChannelCount(out uint count);
    [PreserveSig] int SetMasterVolumeLevel(float db, IntPtr ctx);
    [PreserveSig] int SetMasterVolumeLevelScalar(float v, IntPtr ctx);
    [PreserveSig] int GetMasterVolumeLevel(out float db);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
    [PreserveSig] int SetChannelVolumeLevel(uint channel, float db, IntPtr ctx);
    [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float v, IntPtr ctx);
    [PreserveSig] int GetChannelVolumeLevel(uint channel, out float db);
    [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float v);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr guid, uint flags, out IntPtr session);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr guid, uint flags, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator list);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetSession(int i, out IAudioSessionControl session);
}
[ComImport, Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl {}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr s);
    [PreserveSig] int SetDisplayName(IntPtr s, IntPtr ctx);
    [PreserveSig] int GetIconPath(out IntPtr s);
    [PreserveSig] int SetIconPath(IntPtr s, IntPtr ctx);
    [PreserveSig] int GetGroupingParam(out Guid g);
    [PreserveSig] int SetGroupingParam(ref Guid g, IntPtr ctx);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr sink);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr sink);
    [PreserveSig] int GetSessionIdentifier(out IntPtr s);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr s);
    [PreserveSig] int GetProcessId(out uint pid);
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float v, IntPtr ctx);
    [PreserveSig] int GetMasterVolume(out float v);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr ctx);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
}

static class MeridianAudio {
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint rights, bool inherit, uint pid);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr handle,uint flags,StringBuilder name,ref int length);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    const int Render=0, Capture=1, Multimedia=1;
    static readonly string[] Ids={"mic","output","mix","slack","chrome"};
    static readonly string Pinned=(Environment.GetEnvironmentVariable("MERIDIAN_MIX_PROCESS")??"").Trim();

    static string App(uint pid) {
        if (pid==0) return null;
        IntPtr h=OpenProcess(0x1000,false,pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (h==IntPtr.Zero) return null;
        try {
            int n=2048;
            var path=new StringBuilder(n);
            return QueryFullProcessImageName(h,0,path,ref n)?Path.GetFileNameWithoutExtension(path.ToString()):null;
        } finally { CloseHandle(h); }
    }
    static string MixTarget() {
        if (Pinned.Length!=0) return Pinned.EndsWith(".exe",StringComparison.OrdinalIgnoreCase)?Pinned.Substring(0,Pinned.Length-4):Pinned;
        uint pid;
        return GetWindowThreadProcessId(GetForegroundWindow(),out pid)!=0?App(pid):null;
    }
    static void Check(int hr) { if (hr<0) Marshal.ThrowExceptionForHR(hr); }
    static void Release(object obj) { if(obj!=null && Marshal.IsComObject(obj)) Marshal.ReleaseComObject(obj); }
    static object Open(IMMDevice device, Type type) {
        Guid guid=type.GUID; object value;
        Check(device.Activate(ref guid,23,IntPtr.Zero,out value)); // CLSCTX_ALL
        return value;
    }
    sealed class Level {
        public float Scalar;
        public bool Muted;
    }
    static float Adjust(float v,int ticks) { return Math.Min(1f,Math.Max(0f,v+ticks*.03f)); }
    static Level Endpoint(IMMDevice device,bool toggle,int ticks) {
        var control=(IAudioEndpointVolume)Open(device,typeof(IAudioEndpointVolume));
        try {
            var v=new Level();
            Check(control.GetMasterVolumeLevelScalar(out v.Scalar));
            Check(control.GetMute(out v.Muted));
            if(toggle) Check(control.SetMute(!v.Muted,IntPtr.Zero));
            else if(ticks!=0) Check(control.SetMasterVolumeLevelScalar(Adjust(v.Scalar,ticks),IntPtr.Zero));
            if(toggle||ticks!=0) {
                Check(control.GetMasterVolumeLevelScalar(out v.Scalar));
                Check(control.GetMute(out v.Muted));
            }
            return v;
        } finally {Release(control);}
    }
    sealed class Session {
        public string Name;
        public ISimpleAudioVolume Control;
        public Level Read() {
            var v=new Level();
            Check(Control.GetMasterVolume(out v.Scalar));
            Check(Control.GetMute(out v.Muted));
            return v;
        }
    }
    static Level Group(List<Session> sessions,string name,bool toggle,int ticks) {
        if(String.IsNullOrEmpty(name))return null;
        var group=sessions.FindAll(delegate(Session s){ return String.Equals(s.Name,name,StringComparison.OrdinalIgnoreCase); });
        if(group.Count==0)return null;
        if(toggle||ticks!=0) {
            bool allMuted=group.TrueForAll(delegate(Session s){return s.Read().Muted;});
            foreach(var s in group) {
                if(toggle) Check(s.Control.SetMute(!allMuted,IntPtr.Zero));
                else Check(s.Control.SetMasterVolume(Adjust(s.Read().Scalar,ticks),IntPtr.Zero));
            }
        }
        var result=new Level{Muted=true};
        foreach(var s in group){
            Level v=s.Read();
            result.Scalar=Math.Max(result.Scalar,v.Scalar);
            result.Muted&=v.Muted;
        }
        return result;
    }
    static void Applications(IMMDevice device, Level[] result,int action,bool toggle,int ticks) {
        var target=new[]{MixTarget(),"slack","chrome"};
        var sessions=new List<Session>();
        var manager=(IAudioSessionManager2)Open(device,typeof(IAudioSessionManager2));
        IAudioSessionEnumerator list=null;
        try {
            Check(manager.GetSessionEnumerator(out list));
            int n;Check(list.GetCount(out n));
            for(int i=0;i<n;i++){
                IAudioSessionControl raw=null;
                try {
                    Check(list.GetSession(i,out raw));
                    var s=(IAudioSessionControl2)raw;
                    uint pid; int state;
                    // Ignore expired, cross-process, system and unresolvable sessions.
                    if(s.GetState(out state)!=0 || state==2 || s.GetProcessId(out pid)!=0)continue;
                    string name=App(pid);
                    if(String.IsNullOrEmpty(name)||!Array.Exists(target,x=>String.Equals(x,name,StringComparison.OrdinalIgnoreCase)))continue;
                    sessions.Add(new Session{Name=name,Control=(ISimpleAudioVolume)raw});
                    raw=null; // Transfer this RCW reference to the session list.
                }catch(COMException){}catch(InvalidCastException){}
                finally{Release(raw);}
            }
            // Write once, then read all three channels again. Mix may overlap Slack or Chrome.
            if(action>=2)try{Group(sessions,target[action-2],toggle,ticks);}catch(COMException){}
            for(int i=0;i<3;i++)try{result[2+i]=Group(sessions,target[i],false,0);}catch(COMException){}
        } finally {
            foreach(var s in sessions) Release(s.Control);
            Release(list);Release(manager);
        }
    }

    static void Exchange(string line) {
        string[] fields=line.Split('|');
        bool toggle=fields.Length==2&&fields[0]=="mute";
        int ticks=0;
        bool rotate=fields.Length==3&&fields[0]=="turn"&&Int32.TryParse(fields[2],out ticks)&&ticks>=-100&&ticks<=100;
        int action=toggle||rotate?Array.IndexOf(Ids,fields[1]):-1;
        var result=new Level[Ids.Length];
        IMMDeviceEnumerator devices=null;
        try {
            devices=(IMMDeviceEnumerator)new DeviceEnumerator();
            for(int i=0;i<=1;i++) {
                IMMDevice d=null;
                try{
                    Check(devices.GetDefaultAudioEndpoint(i==0?Capture:Render,Multimedia,out d));
                    try{result[i]=Endpoint(d,action==i&&toggle,action==i?ticks:0);}catch(COMException){}catch(InvalidCastException){}
                    if(i==1)Applications(d,result,action,toggle,ticks);
                }catch(COMException){}catch(InvalidCastException){}
                finally{Release(d);}
            }
        }catch(COMException){}
        finally{Release(devices);}
        for(int i=0;i<Ids.Length;i++){
            Level v=result[i];
            string state=v==null?"-|0":((int)Math.Round(v.Scalar*100))+"|"+(v.Muted?"1":"0");
            Console.WriteLine(Ids[i]+"|"+state);
        }
        Console.WriteLine("."); Console.Out.Flush();
    }
    [MTAThread] static void Main(){
        try{
            string line;
            while((line=Console.ReadLine())!=null)Exchange(line);
        }catch(IOException){}
    }
}
