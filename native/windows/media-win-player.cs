using System;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text;
using System.Diagnostics;
using System.Web.Script.Serialization;
using Windows.Foundation;
using Windows.Media;
using Windows.Media.Control;

static class MeridianMedia {
    sealed class State {
        public string player="", title="", artist="", repeat=null, notice=null;
        public bool? playing=null;
    }
    static T Wait<T>(IAsyncOperation<T> op) {
        var watch=Stopwatch.StartNew();
        while(op.Status==AsyncStatus.Started){
            if(watch.ElapsedMilliseconds>2400){op.Cancel();throw new TimeoutException();}
            Thread.Sleep(10);
        }
        return op.GetResults();
    }
    [StructLayout(LayoutKind.Sequential)] struct Key {
        public ushort code, scan;
        public uint flags, time;
        public UIntPtr info;
    }
    [StructLayout(LayoutKind.Sequential)] struct Mouse {
        public int x,y;
        public uint data,flags,time;
        public UIntPtr info;
    }
    [StructLayout(LayoutKind.Explicit)] struct Payload {
        [FieldOffset(0)] public Key key;
        [FieldOffset(0)] public Mouse mouse;
    }
    [StructLayout(LayoutKind.Sequential)] struct Input {
        public uint type;
        public Payload value;
    }
    [DllImport("user32.dll",SetLastError=true)]
    static extern uint SendInput(uint count,Input[] events,int size);
    static void SystemKey(string action,State state){
        if(action=="status"){state.notice="No session";return;}
        if(action=="repeat"){state.notice="No repeat";return;}
        ushort code=(ushort)(action=="previous"?0xB1:action=="next"?0xB0:0xB3);
        var pair=new Input[2];
        for(int i=0;i<2;i++){
            pair[i].type=1;
            pair[i].value.key.code=code;
            pair[i].value.key.flags=(uint)(1+i*2); // extended, then extended + up
        }
        state.player="Windows";
        state.notice=SendInput(2,pair,Marshal.SizeOf(typeof(Input)))==2?"Media key":"Unavailable";
    }
    static string Name(string source){
        if(String.IsNullOrEmpty(source))return "Windows";
        string id=source.ToLowerInvariant();
        if(id.Contains("spotify"))return "Spotify";
        if(id.Contains("applemusic"))return "Music";
        if(id.Contains("msedge"))return "Edge";
        if(id.Contains("chrome"))return "Chrome";
        if(id.Contains("firefox"))return "Firefox";
        if(id.Contains("vlc"))return "VLC";
        return "Windows";
    }
    static string Mode(MediaPlaybackAutoRepeatMode? mode) {
        if(mode==MediaPlaybackAutoRepeatMode.None)return "off";
        if(mode==MediaPlaybackAutoRepeatMode.List)return "all";
        if(mode==MediaPlaybackAutoRepeatMode.Track)return "one";
        return null;
    }
    static void Run(string action,State state) {
        GlobalSystemMediaTransportControlsSession session=null;
        try{
            var manager=Wait(GlobalSystemMediaTransportControlsSessionManager.RequestAsync());
            if(manager!=null)session=manager.GetCurrentSession();
        }catch(Exception){}
        if(session==null){SystemKey(action,state);return;}
        state.player=Name(session.SourceAppUserModelId);
        var info=session.GetPlaybackInfo();
        if(info==null){state.notice="Unavailable";return;}
        var c=info.Controls;
        bool ok=true;
        if(action=="repeat"){
            string mode=Mode(info.AutoRepeatMode);
            if(mode==null||!c.IsRepeatEnabled)state.notice="No repeat";
            else {
                var next=mode=="off"?MediaPlaybackAutoRepeatMode.List:
                    mode=="all"?MediaPlaybackAutoRepeatMode.Track:MediaPlaybackAutoRepeatMode.None;
                ok=Wait(session.TryChangeAutoRepeatModeAsync(next));
            }
        }else if(action=="previous")ok=c.IsPreviousEnabled&&Wait(session.TrySkipPreviousAsync());
        else if(action=="next")ok=c.IsNextEnabled&&Wait(session.TrySkipNextAsync());
        else if(action=="playpause"){
            if(c.IsPlayPauseToggleEnabled)ok=Wait(session.TryTogglePlayPauseAsync());
            else if(info.PlaybackStatus==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
                ok=c.IsPauseEnabled&&Wait(session.TryPauseAsync());
            else ok=c.IsPlayEnabled&&Wait(session.TryPlayAsync());
        }
        if(!ok)state.notice="Unsupported";
        if(action!="status"&&ok)Thread.Sleep(100);
        // No speculative state. Players can accept a command and update asynchronously.
        info=session.GetPlaybackInfo();
        if(info!=null){
            state.repeat=Mode(info.AutoRepeatMode);
            var p=info.PlaybackStatus;
            if(p==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)state.playing=true;
            if(p==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Paused||
               p==GlobalSystemMediaTransportControlsSessionPlaybackStatus.Stopped)state.playing=false;
        }
        try{
            var track=Wait(session.TryGetMediaPropertiesAsync());
            if(track!=null){state.title=track.Title??"";state.artist=track.Artist??"";}
        }catch(Exception){}
    }
    [MTAThread] static void Main(string[] args) {
        if(args.Length!=1||Array.IndexOf(new[]{"previous","next","playpause","repeat","status","info"},args[0])<0)return;
        var state=new State();
        try{Run(args[0]=="info"?"status":args[0],state);}catch(Exception){state.notice="Unavailable";}
        Console.OutputEncoding=new UTF8Encoding(false);
        Console.WriteLine(new JavaScriptSerializer().Serialize(state));
    }
}
