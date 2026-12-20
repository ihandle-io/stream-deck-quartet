// Afterglow's stereo voice rack. Both live playback and WAV export use Pair().
using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Threading;
using static System.Math;

[DataContract] sealed class Message {
    [DataMember] public string type {get;set;}
    [DataMember] public int scene {get;set;}
    [DataMember] public double? level {get;set;}
    [DataMember] public double? space {get;set;}
    [DataMember] public double[][] voices {get;set;}
    [DataMember] public double at {get;set;}
}

sealed class Voice {
    public readonly int kind;
    readonly int scene;
    double time,omega,gain,send,end,ls,rs,release=1,sm,mid;
    uint seed;
    public bool dying;
    public bool Alive => time<end;
    public Voice(int k,int note,double velocity,int s,uint serial) {
        kind=k; scene=s; seed=(serial*91648253u)|1;
        double pan=0,hz=440*Pow(2,(Min(96,Max(23,note))-69)/12.0);
        switch(k){
            case 0: gain=.81;send=.025;end=.78;hz=s==0?50:s==1?64:55;break;
            case 1: pan=-.07;gain=.47;send=.29;end=.46;hz=s==1?520:s==2?185:215;break;
            case 2: gain=.51;send=.1;end=1.24;break;
            case 3: pan=.28*Sin(note*1.8);gain=.37;send=.88;end=s==1?1.04:2.1;break;
            default: pan=.15*Sin(note*1.3);gain=.39;send=1;end=s==1?1.26:2.25;break;
        }
        gain*=velocity; omega=2*PI*hz; ls=Sqrt(1-pan);rs=Sqrt(1+pan);
    }
    double Noise(){
        seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;
        double n=unchecked((int)seed)/2147483648.0;
        sm+=.52*(n-sm);mid+=.13*(n-mid);
        return sm-mid;
    }
    public void Add(ref double left,ref double right,ref double sendL,ref double sendR){
        double t=time,x=omega*t,y,attack;
        switch(kind){
            case 0:
                x+=(scene==1?7:11.8)*(1-Exp(-78*t));
                y=(Sin(x)+.18*Sin(2*x)*Exp(-16*t))*Exp(-(scene==1?12:8)*t)+.27*Noise()*Exp(-270*t);
                attack=1400;break;
            case 1:
                if(scene==1)y=(Sin(x)+.64*Sin(2.81*x))*Exp(-44*t)+(.32*Sin(3.67*x)+Noise()*1.3)*Exp(-85*t);
                else y=.6*(Sin(x)+.52*Sin(1.67*x))*Exp(-29*t)+Noise()*(scene==2?1.35*Exp(-18*t):1.72*Exp(-20*t));
                attack=1750;break;
            case 2:
                double e=Exp(-10*t);
                y=Sin(x+e*.2*Sin(x));
                if(scene==0)y+=(.29+.17*e)*Sin(2*x)+.2*e*Sin(3*x);
                else if(scene==1)y+=.45*e*Sin(2.01*x)+.17*e*Sin(4.01*x);
                else y+=.3*Sin(2*x)+.08*Sin(3*x)+.13*Noise()*Exp(-120*t);
                y*=Exp(-(scene==1?6.7:5)*t);attack=355;break;
            case 3:
                if(scene==0)y=(Sin(x+.71*Exp(-8*t)*Sin(2.003*x))+.24*Sin(3.47*x)*Exp(-5*t)+.08*Sin(5.11*x)*Exp(-9*t))*Exp(-3.75*t);
                else if(scene==1)y=Sin(x)*Exp(-6.2*t)+.43*Sin(3.997*x)*Exp(-21*t)+.14*Noise()*Exp(-147*t);
                else y=(Sin(x+.9*Exp(-8*t)*Sin(2.01*x))+.25*Sin(2.001*x)*Exp(-2*t))*(.93+.07*Sin(31*t))*Exp(-3.9*t);
                attack=scene==1?850:470;break;
            default:
                x+=.11*Sin(31.3*t)*(1-Exp(-6*t));
                if(scene==0)y=(.7*Sin(x)+.31*Sin(1.004*x)+(.26*Sin(2*x)+.16*Sin(3*x))*Exp(-3*t))*Exp(-2.87*t);
                else if(scene==1)y=(Sin(x)+(.4*Sin(2*x)+.18*Sin(3.01*x))*Exp(-5*t))*Exp(-5.3*t);
                else y=(Sin(x+.51*Exp(-6*t)*Sin(3.003*x))+.19*Sin(2*x))*Exp(-3.1*t)*(.92+.08*Cos(29*t));
                attack=scene==1?450:165;break;
        }
        if(dying)release=Max(0,release-1.0/864);
        y*=gain*(1-Exp(-attack*t))*Min(1,(end-t)*55)*release;
        time=release==0?end:t+1.0/48000;
        left+=y*ls;right+=y*rs;sendL+=y*ls*send;sendR+=y*rs*send;
    }
}

sealed class Synth {
    readonly List<Voice> voices=new List<Voice>(48);
    readonly double[] dl=new double[16384],dr=new double[16384];
    int idx,age,tail;uint serial;
    double target=.45,level=.45,space=.30,wet=.30,lowL,lowR,fade=1;
    bool stopping;
    void ClearEcho(){age=0;lowL=lowR=0;fade=1;stopping=false;}
    void Apply(Message m){
        if(m.type=="stop"){
            foreach(var v in voices)v.dying=true;
            stopping=true;tail=Min(tail,960);return;
        }
        if(m.level.HasValue){target=Min(1,Max(0,m.level.Value));if(tail==0)level=target;}
        if(m.space.HasValue){space=Min(1,Max(0,m.space.Value));if(tail==0)wet=space;}
        if(m.type!="hit"||m.voices==null)return;
        foreach(var entry in m.voices.Take(40)){
            if(entry==null||entry.Length<3||entry[0]<0||entry[0]>4||entry[1]<0||entry[1]>127||entry[2]<=0)continue;
            int k=(int)entry[0];
            if(stopping)ClearEcho();
            if(k==0||k==2)foreach(var v in voices)if(v.kind==k)v.dying=true;
            if(voices.Count>=48)voices.RemoveAt(0);
            voices.Add(new Voice(k,(int)entry[1],Min(1,entry[2]),m.scene,++serial));tail=240000;
        }
    }
    void Pair(short[] output,int j,double scale=1){
        if(tail==0){output[j]=output[j+1]=0;return;}
        double l=0,r=0,sl=0,sr=0;
        for(int i=voices.Count-1;i>=0;i--){
            var v=voices[i];v.Add(ref l,ref r,ref sl,ref sr);
            if(!v.Alive)voices.RemoveAt(i);
        }
        double a=age>=11413?dl[(idx-11413)&16383]:0,b=age>=15329?dr[(idx-15329)&16383]:0;
        double e=age>=1621?dl[(idx-1621)&16383]:0,f=age>=2389?dr[(idx-2389)&16383]:0;
        lowL+=.36*(a-lowL);lowR+=.36*(b-lowR);
        double fb=.22+.32*wet;
        dl[idx]=sl+fb*lowR+.15*f;dr[idx]=sr+fb*lowL+.15*e;
        idx=(idx+1)&16383;age=Min(16384,age+1);
        level+=.008*(target-level);wet+=.003*(space-wet);
        if(stopping)fade=Max(0,fade-1.0/864);
        l+=wet*fade*(.55*lowL+.25*f);r+=wet*fade*(.55*lowR+.25*e);
        double factor=level*Min(1,tail/960.0)*1.14;
        if(--tail==0)ClearEcho();
        output[j]=(short)Round(Tanh(l*factor)*.93*32767*scale);
        output[j+1]=(short)Round(Tanh(r*factor)*.93*32767*scale);
    }
    static IEnumerable<Message> Input(){
        var json=new DataContractJsonSerializer(typeof(Message));
        string line;
        while((line=Console.ReadLine())!=null){
            if(line.Length==0||line.Length>65536)continue;
            using(var bytes=new MemoryStream(Encoding.UTF8.GetBytes(line)))yield return (Message)json.ReadObject(bytes);
        }
    }
    void Render(string path,double seconds){
        if(!(seconds>0&&seconds<=300))throw new ArgumentException();
        int frames=(int)Round(seconds*48000);
        var commands=new Queue<Message>(Input().OrderBy(m=>m.at));
        var samples=new short[2];
        using(var writer=new BinaryWriter(new FileStream(path,FileMode.CreateNew,FileAccess.Write))){
            writer.Write(Encoding.ASCII.GetBytes("RIFF"));writer.Write(36+4*frames);
            writer.Write(Encoding.ASCII.GetBytes("WAVEfmt "));writer.Write(16);writer.Write((short)1);
            writer.Write((short)2);writer.Write(48000);writer.Write(192000);writer.Write((short)4);writer.Write((short)16);
            writer.Write(Encoding.ASCII.GetBytes("data"));writer.Write(4*frames);
            for(int i=0;i<frames;i++){
                while(commands.Count>0&&Round(commands.Peek().at*48000)<=i)Apply(commands.Dequeue());
                Pair(samples,0,Min(1,(frames-i)/960.0));
                writer.Write(samples[0]);writer.Write(samples[1]);
            }
        }
    }
    [StructLayout(LayoutKind.Sequential, Pack=2)]
    struct Format {public ushort tag,channels; public int rate,bytes; public ushort align,bits,extra;}
    [StructLayout(LayoutKind.Sequential)]
    struct Header {public IntPtr data; public int size,recorded; public IntPtr user; public uint flags,loops; public IntPtr next,reserved;}
    [DllImport("winmm.dll")]static extern int waveOutOpen(out IntPtr device,int id,ref Format fmt,IntPtr signal,IntPtr context,uint flags);
    [DllImport("winmm.dll")]static extern int waveOutPrepareHeader(IntPtr device,IntPtr p,int size);
    [DllImport("winmm.dll")]static extern int waveOutUnprepareHeader(IntPtr device,IntPtr p,int size);
    [DllImport("winmm.dll")]static extern int waveOutWrite(IntPtr device,IntPtr p,int size);
    [DllImport("winmm.dll")]static extern int waveOutReset(IntPtr device);
    [DllImport("winmm.dll")]static extern int waveOutClose(IntPtr device);
    static void Check(int code){if(code!=0)throw new IOException();}
    void Live(){
        var q=new BlockingCollection<Message>(512);
        new Thread(()=>{try{foreach(var m in Input())q.Add(m);}catch{}finally{q.CompleteAdding();}}){IsBackground=true}.Start();
        // Keep four 8 ms buffers queued. Only the renderer owns the voice rack.
        var samples=new short[768];
        var headers=new List<IntPtr>(4);
        int size=Marshal.SizeOf(typeof(Header)),offset=(int)Marshal.OffsetOf(typeof(Header),"flags");
        var fmt=new Format {tag=1,channels=2,rate=48000,bytes=192000,align=4,bits=16};
        using(var signal=new AutoResetEvent(false)){
            IntPtr device;
            Check(waveOutOpen(out device,-1,ref fmt,signal.SafeWaitHandle.DangerousGetHandle(),IntPtr.Zero,0x50000));
            try {
                for(int i=0;i<4;i++){
                    var p=Marshal.AllocHGlobal(size+samples.Length*2);
                    Marshal.StructureToPtr(new Header{data=p+size,size=samples.Length*2},p,false);
                    Check(waveOutPrepareHeader(device,p,size));headers.Add(p);
                }
                int current=0;
                while(!q.IsCompleted){
                    var h=headers[current];
                    if((Marshal.ReadInt32(h,offset)&16)!=0){
                        if(!signal.WaitOne(1200))throw new IOException();
                        continue;
                    }
                    Message m;
                    while(q.TryTake(out m))Apply(m);
                    for(int i=0;i<samples.Length;i+=2)Pair(samples,i);
                    Marshal.Copy(samples,0,h+size,samples.Length);
                    Check(waveOutWrite(device,h,size));
                    current=(current+1)%4;
                }
            } finally {
                waveOutReset(device);
                foreach(var h in headers)if(waveOutUnprepareHeader(device,h,size)==0)Marshal.FreeHGlobal(h);
                waveOutClose(device);
            }
        }
    }
    static int Main(string[] args){
        try {
            var rack=new Synth();
            if(args.Length==0)rack.Live();
            else if(args.Length==3&&args[0]=="--wav")rack.Render(args[1],double.Parse(args[2],CultureInfo.InvariantCulture));
            else return 64;
            return 0;
        }catch{return 1;}
    }
}
