// Meridian Windows counters. Framework 4.8, no service installation.
// Only aggregate metrics leave this process, as invariant-culture JSON lines.
using System;
using System.IO;
using System.Diagnostics;
using System.Globalization;
using System.Collections.Generic;
using System.Management;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Threading;
using System.Text;

static class MeridianMetrics {
    const string Kernel="kernel32.dll";
    [DllImport(Kernel)] static extern bool GetSystemTimes(out long idle,out long kernel,out long user);
    [StructLayout(LayoutKind.Sequential)] struct Memory {
        public uint Size,Load;
        public ulong Total,Available,Page,FreePage,Virtual,FreeVirtual,Extended;
    }
    [DllImport(Kernel)] static extern bool GlobalMemoryStatusEx(ref Memory data);
    [StructLayout(LayoutKind.Sequential)] struct Power {
        public byte AC,Flags,Percent,Saver;
        public uint Remaining,Full;
    }
    [DllImport(Kernel)] static extern bool GetSystemPowerStatus(out Power data);

    sealed class Sample {
        public long Idle,KernelTime,User;
        public bool Valid;
        public Dictionary<string,long[]> Bytes=new Dictionary<string,long[]>();
        public long Time=Stopwatch.GetTimestamp();
        public Sample() {
            Valid=GetSystemTimes(out Idle,out KernelTime,out User);
            try {
                foreach(var nic in NetworkInterface.GetAllNetworkInterfaces())try {
                    var kind=nic.NetworkInterfaceType;
                    if(nic.OperationalStatus!=OperationalStatus.Up ||
                       (kind!=NetworkInterfaceType.Ethernet && kind!=NetworkInterfaceType.Wireless80211
                        && kind!=NetworkInterfaceType.GigabitEthernet && kind!=NetworkInterfaceType.FastEthernetT))continue;
                    var stats=nic.GetIPStatistics();
                    Bytes[nic.Id]=new[]{stats.BytesReceived,stats.BytesSent};
                }catch(NetworkInformationException){}
            }catch(NetworkInformationException){}
        }
    }

    // PDH translates the English category and counter on localized Windows.
    [StructLayout(LayoutKind.Sequential)] struct PdhValue {public uint Status; public double Number;}
    [StructLayout(LayoutKind.Sequential)] struct PdhItem {public IntPtr Name; public PdhValue Value;}
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhOpenQuery(string source,IntPtr data,out IntPtr query);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr q,string path,IntPtr data,out IntPtr counter);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
    [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr q);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr c,uint format,ref uint bytes,ref uint count,IntPtr buf);
    sealed class Gpu : IDisposable {
        IntPtr query,counter;
        int delay;
        public void Dispose(){
            if(query!=IntPtr.Zero)PdhCloseQuery(query);
            query=counter=IntPtr.Zero;
        }
        public double? Poll(){
            if(delay>0){delay--;return null;}
            try {
                if(query==IntPtr.Zero){
                    if(PdhOpenQuery(null,IntPtr.Zero,out query)!=0 ||
                       PdhAddEnglishCounter(query,@"\GPU Engine(*)\Utilization Percentage",IntPtr.Zero,out counter)!=0){
                        Dispose();delay=60;return null;
                    }
                    PdhCollectQueryData(query);
                    return null;
                }
                if(PdhCollectQueryData(query)!=0){Dispose();delay=5;return null;}
                uint bytes=0,count=0;
                const uint FormatDouble=0x200,MoreData=0x800007d2;
                if(PdhGetFormattedCounterArray(counter,FormatDouble,ref bytes,ref count,IntPtr.Zero)!=MoreData
                    || bytes==0 || bytes>16777216)return null;
                IntPtr buffer=Marshal.AllocHGlobal((int)bytes);
                try {
                    int stride=Marshal.SizeOf(typeof(PdhItem));
                    if(PdhGetFormattedCounterArray(counter,FormatDouble,ref bytes,ref count,buffer)!=0
                        || count>bytes/stride)return null;
                    var engines=new Dictionary<string,double>(StringComparer.OrdinalIgnoreCase);
                    double? peak=null;
                    for(int i=0;i<count;i++){
                        var item=(PdhItem)Marshal.PtrToStructure(IntPtr.Add(buffer,i*stride),typeof(PdhItem));
                        if(item.Value.Status>1||item.Name==IntPtr.Zero||item.Value.Number<0)continue;
                        string name=Marshal.PtrToStringUni(item.Name);
                        int first=name.IndexOf("luid_",StringComparison.OrdinalIgnoreCase);
                        if(first<0)continue;
                        // Ignore the pid prefix and any per-application duplicate suffix.
                        string key=name.Substring(first).Split('#')[0];
                        double total;engines.TryGetValue(key,out total);
                        engines[key]=total+=item.Value.Number;
                        peak=Math.Min(100,Math.Max(peak??0,total));
                    }
                    return peak;
                }finally{Marshal.FreeHGlobal(buffer);}
            }catch(Exception){Dispose();delay=60;return null;}
        }
    }

    sealed class Temperatures {
        public double? Cpu,Gpu;
        public long Stamp=Stopwatch.GetTimestamp();
    }
    static volatile Temperatures temps=new Temperatures();
    static void Sensors(){
        for(;;){
            var t=new Temperatures();
            foreach(string ns in new[]{@"root\LibreHardwareMonitor",@"root\OpenHardwareMonitor"}){
                try {
                    using(var s=new ManagementObjectSearcher(ns,"SELECT Identifier, Name, Value FROM Sensor WHERE SensorType='Temperature'")){
                        s.Options.Timeout=TimeSpan.FromSeconds(2);
                        using(var rows=s.Get()){
                            foreach(ManagementObject row in rows)using(row){
                                if(row["Value"]==null)continue;
                                double c=Convert.ToDouble(row["Value"]);
                                if(c < -50 || c > 180)continue;
                                string id=(row["Identifier"]+"").ToLowerInvariant();
                                string name=(row["Name"]+"").ToLowerInvariant();
                                if((id.Contains("cpu")||name.StartsWith("cpu ")) &&
                                   (name.Contains("package")||name.Contains("tctl")||name.Contains("tdie")))
                                    t.Cpu=Math.Max(t.Cpu??c,c);
                                if(id.Contains("gpu") && (name=="gpu core"||name=="gpu temperature"||name=="gpu"))
                                    t.Gpu=Math.Max(t.Gpu??c,c);
                            }
                        }
                    }
                }catch(Exception){}
                if(t.Cpu.HasValue||t.Gpu.HasValue)break;
            }
            temps=t;
            Thread.Sleep(t.Cpu.HasValue||t.Gpu.HasValue?5000:60000);
        }
    }
    static string Number(double? value){
        if(!value.HasValue||Double.IsNaN(value.Value)||Double.IsInfinity(value.Value))return "null";
        return value.Value.ToString("0.###",CultureInfo.InvariantCulture);
    }
    static void Metrics(){
        new Thread(Sensors){IsBackground=true}.Start();
        using(var gpu=new Gpu()){
            var old=new Sample(); gpu.Poll();
            Thread.Sleep(300);
            for(;;){
                var current=new Sample();
                double seconds=(current.Time-old.Time)/(double)Stopwatch.Frequency;
                double? cpu=null,down=null,up=null,ram=null,ramGB=null,totalGB=null,battery=null;
                if(seconds>0 && seconds<=5){
                    long elapsed=current.KernelTime-old.KernelTime+current.User-old.User;
                    long idle=current.Idle-old.Idle;
                    if(old.Valid&&current.Valid&&elapsed>0&&idle>=0&&idle<=elapsed)cpu=100.0*(elapsed-idle)/elapsed;
                    foreach(var item in current.Bytes){
                        long[] last;
                        if(!old.Bytes.TryGetValue(item.Key,out last))continue;
                        long rx=item.Value[0]-last[0],tx=item.Value[1]-last[1];
                        if(rx>=0)down=(down??0)+rx*8.0/seconds/1000000;
                        if(tx>=0)up=(up??0)+tx*8.0/seconds/1000000;
                    }
                }
                old=current;
                var m=new Memory{Size=(uint)Marshal.SizeOf(typeof(Memory))};
                if(GlobalMemoryStatusEx(ref m)&&m.Total>0&&m.Total>=m.Available){
                    double used=m.Total-m.Available;
                    ram=100*used/m.Total;ramGB=used/1073741824;totalGB=m.Total/1073741824.0;
                }
                Power p;string plugged="null";
                if(GetSystemPowerStatus(out p)){
                    if(p.Flags!=255 && (p.Flags&128)==0 && p.Percent<=100)battery=p.Percent;
                    if(p.AC<=1)plugged=p.AC==1?"true":"false";
                }
                var tempsNow=temps;
                if(current.Time-tempsNow.Stamp>12*Stopwatch.Frequency)tempsNow=new Temperatures();
                Console.WriteLine("{\"cpu\":"+Number(cpu)+",\"ram\":"+Number(ram)+",\"ramGB\":"+Number(ramGB)+
                    ",\"ramTotalGB\":"+Number(totalGB)+",\"gpu\":"+Number(gpu.Poll())+
                    ",\"down\":"+Number(down)+",\"up\":"+Number(up)+",\"cpuTemp\":"+Number(tempsNow.Cpu)+
                    ",\"gpuTemp\":"+Number(tempsNow.Gpu)+",\"battery\":"+Number(battery)+",\"plugged\":"+plugged+"}");
                Console.Out.Flush();
                int spent=(int)((Stopwatch.GetTimestamp()-current.Time)*1000.0/Stopwatch.Frequency);
                Thread.Sleep(Math.Max(10,1000-spent));
            }
        }
    }

    // Read only newly appended PresentMon rows. No executable, tracing or elevation.
    static string[] Csv(string text){
        var fields=new List<string>();var value=new StringBuilder();bool quoted=false;
        for(int i=0;i<text.Length;i++){
            char c=text[i];
            if(c=='"'){
                if(quoted && i+1<text.Length && text[i+1]=='"'){i++;value.Append('"');}
                else quoted=!quoted;
            }else if(c==','&&!quoted){fields.Add(value.ToString().Trim());value.Clear();}
            else value.Append(c);
        }
        fields.Add(value.ToString().Trim());
        return fields.ToArray();
    }
    sealed class Bucket {public double Milliseconds;public int Frames;}
    sealed class Trace {
        long offset=-1;
        string partial="",header="";
        readonly string file,app;
        public Trace(string path,string filter){
            file=path;app=filter;
        }
        public double? Next(){
            using(var f=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
                var line=new List<byte>();
                while(line.Count<16384){
                    int b=f.ReadByte();
                    if(b<0)return null;
                    if(b==10)break;
                    line.Add((byte)b);
                }
                string title=Encoding.UTF8.GetString(line.ToArray()).TrimStart('\uFEFF');
                if(header!=title||offset<0||offset>f.Length||f.Length-offset>2097152){
                    header=title;offset=f.Length;partial="";return null;
                }
                int bytes=(int)(f.Length-offset);
                if(bytes<=0)return null;
                var buffer=new byte[bytes];int n=0;
                f.Position=offset;
                while(n<bytes){
                    int got=f.Read(buffer,n,bytes-n);if(got==0)break;n+=got;
                }
                offset+=n;
                string[] lines=(partial+Encoding.UTF8.GetString(buffer,0,n)).Split('\n');
                partial=lines[lines.Length-1];if(partial.Length>16384)partial="";
                string[] cols=Csv(title);
                int process=Array.IndexOf(cols,"Application"),pid=Array.IndexOf(cols,"ProcessID");
                int chain=Array.IndexOf(cols,"SwapChainAddress"),ms=Array.IndexOf(cols,"MsBetweenPresents");
                if(ms<0)ms=Array.IndexOf(cols,"FrameTime");
                if(process<0||pid<0||chain<0||ms<0)return null;
                var buckets=new Dictionary<string,Bucket>();
                Bucket best=null;
                for(int i=0;i<lines.Length-1;i++){
                    string[] row=Csv(lines[i]);
                    if(row.Length!=cols.Length||(!String.IsNullOrEmpty(app)&&!String.Equals(row[process],app,StringComparison.OrdinalIgnoreCase)))continue;
                    double duration;
                    if(!Double.TryParse(row[ms],NumberStyles.Float,CultureInfo.InvariantCulture,out duration)||!(duration>0)||duration>60000)continue;
                    string key=row[pid]+"/"+row[chain];
                    Bucket bucket;
                    if(!buckets.TryGetValue(key,out bucket))buckets.Add(key,bucket=new Bucket());
                    bucket.Frames++;bucket.Milliseconds+=duration;
                    if(best==null||bucket.Frames>best.Frames)best=bucket;
                }
                return best==null?(double?)null:1000.0*best.Frames/best.Milliseconds;
            }
        }
    }
    static void Fps(){
        string file=Environment.GetEnvironmentVariable("MERIDIAN_PRESENTMON_CSV");
        if(String.IsNullOrEmpty(file)||file.Length<7||file[1]!=':'||!file.EndsWith(".csv",StringComparison.OrdinalIgnoreCase))return;
        if(new DriveInfo(file.Substring(0,1)).DriveType!=DriveType.Fixed)return;
        var trace=new Trace(file,Environment.GetEnvironmentVariable("MERIDIAN_PRESENTMON_APP"));
        for(;;){
            double? fps=null;
            try{fps=trace.Next();}catch(IOException){}catch(UnauthorizedAccessException){}
            Console.WriteLine("{\"fps\":"+Number(fps)+"}");Console.Out.Flush();
            Thread.Sleep(1000);
        }
    }
    static void Main(string[] args){
        try {
            if(args.Length==1&&args[0]=="metrics")Metrics();
            else if(args.Length==1&&args[0]=="fps")Fps();
        }catch(IOException){}
    }
}
