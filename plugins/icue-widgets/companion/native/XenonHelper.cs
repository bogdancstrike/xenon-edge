// XenonHelper - native Windows helper for the Xenon Edge Companion.
// Line-delimited JSON over stdin/stdout. Compiled with the .NET Framework csc (C# 5).
//
// Request : {"id":1,"cmd":"audio.state"}
// Response: {"id":1,"ok":true,"result":{...}}   or {"id":1,"ok":false,"error":"..."}
// Events  : {"event":"spectrum","bands":[...],"peak":0.4}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace XenonEdge
{
    // ------------------------------------------------------------------ Core Audio COM interop
    enum EDataFlow { eRender = 0, eCapture = 1, eAll = 2 }
    enum ERole { eConsole = 0, eMultimedia = 1, eCommunications = 2 }

    [StructLayout(LayoutKind.Sequential)]
    struct PROPERTYKEY { public Guid fmtid; public int pid; public PROPERTYKEY(Guid g, int p) { fmtid = g; pid = p; } }

    [StructLayout(LayoutKind.Explicit)]
    struct PROPVARIANT
    {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pointerValue;
        [FieldOffset(8)] public long longValue;
        [FieldOffset(16)] public long padding; // PROPVARIANT is 24 bytes on x64
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCom { }
    [ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClientCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(EDataFlow dataFlow, int stateMask, out IMMDeviceCollection devices);
        [PreserveSig] int GetDefaultAudioEndpoint(EDataFlow dataFlow, ERole role, out IMMDevice device);
        [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice device);
        [PreserveSig] int RegisterEndpointNotificationCallback(IntPtr client);
        [PreserveSig] int UnregisterEndpointNotificationCallback(IntPtr client);
    }

    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceCollection
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int Item(int index, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
        [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
        [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetState(out int state);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetAt(int index, out PROPERTYKEY key);
        [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
        [PreserveSig] int SetValue(ref PROPERTYKEY key, ref PROPVARIANT value);
        [PreserveSig] int Commit();
    }

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume
    {
        [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
        [PreserveSig] int GetChannelCount(out int count);
        [PreserveSig] int SetMasterVolumeLevel(float levelDB, ref Guid ctx);
        [PreserveSig] int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
        [PreserveSig] int GetMasterVolumeLevel(out float levelDB);
        [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
        [PreserveSig] int SetChannelVolumeLevel(int ch, float levelDB, ref Guid ctx);
        [PreserveSig] int SetChannelVolumeLevelScalar(int ch, float level, ref Guid ctx);
        [PreserveSig] int GetChannelVolumeLevel(int ch, out float levelDB);
        [PreserveSig] int GetChannelVolumeLevelScalar(int ch, out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
        [PreserveSig] int GetVolumeStepInfo(out int step, out int stepCount);
        [PreserveSig] int VolumeStepUp(ref Guid ctx);
        [PreserveSig] int VolumeStepDown(ref Guid ctx);
        [PreserveSig] int QueryHardwareSupport(out int mask);
        [PreserveSig] int GetVolumeRange(out float min, out float max, out float inc);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation
    {
        [PreserveSig] int GetPeakValue(out float peak);
        [PreserveSig] int GetMeteringChannelCount(out int count);
        [PreserveSig] int GetChannelsPeakValues(int count, [Out, MarshalAs(UnmanagedType.LPArray)] float[] peaks);
        [PreserveSig] int QueryHardwareSupport(out int mask);
    }

    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionManager2
    {
        [PreserveSig] int GetAudioSessionControl(IntPtr guid, int flags, out IntPtr ctl);
        [PreserveSig] int GetSimpleAudioVolume(IntPtr guid, int flags, out IntPtr vol);
        [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
        [PreserveSig] int RegisterSessionNotification(IntPtr n);
        [PreserveSig] int UnregisterSessionNotification(IntPtr n);
        [PreserveSig] int RegisterDuckNotification([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr n);
        [PreserveSig] int UnregisterDuckNotification(IntPtr n);
    }

    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionEnumerator
    {
        [PreserveSig] int GetCount(out int count);
        [PreserveSig] int GetSession(int index, out IAudioSessionControl2 session);
    }

    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioSessionControl2
    {
        [PreserveSig] int GetState(out int state);
        [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
        [PreserveSig] int SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, ref Guid ctx);
        [PreserveSig] int GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
        [PreserveSig] int SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid ctx);
        [PreserveSig] int GetGroupingParam(out Guid g);
        [PreserveSig] int SetGroupingParam(ref Guid g, ref Guid ctx);
        [PreserveSig] int RegisterAudioSessionNotification(IntPtr n);
        [PreserveSig] int UnregisterAudioSessionNotification(IntPtr n);
        [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
        [PreserveSig] int GetProcessId(out int pid);
        [PreserveSig] int IsSystemSoundsSession();
        [PreserveSig] int SetDuckingPreference([MarshalAs(UnmanagedType.Bool)] bool optOut);
    }

    [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISimpleAudioVolume
    {
        [PreserveSig] int SetMasterVolume(float level, ref Guid ctx);
        [PreserveSig] int GetMasterVolume(out float level);
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        [PreserveSig] int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        [PreserveSig] int GetBufferSize(out int frames);
        [PreserveSig] int GetStreamLatency(out long latency);
        [PreserveSig] int GetCurrentPadding(out int padding);
        [PreserveSig] int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        [PreserveSig] int GetMixFormat(out IntPtr format);
        [PreserveSig] int GetDevicePeriod(out long def, out long min);
        [PreserveSig] int Start();
        [PreserveSig] int Stop();
        [PreserveSig] int Reset();
        [PreserveSig] int SetEventHandle(IntPtr handle);
        [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        [PreserveSig] int GetBuffer(out IntPtr data, out int frames, out int flags, out long devicePosition, out long qpcPosition);
        [PreserveSig] int ReleaseBuffer(int frames);
        [PreserveSig] int GetNextPacketSize(out int frames);
    }

    [ComImport, Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPolicyConfig
    {
        [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr fmt);
        [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, int def, IntPtr fmt);
        [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
        [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr a, IntPtr b);
        [PreserveSig] int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, int def, IntPtr a, IntPtr b);
        [PreserveSig] int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr a);
        [PreserveSig] int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr mode);
        [PreserveSig] int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr key, IntPtr value);
        [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, ERole role);
        [PreserveSig] int SetEndpointVisibility([MarshalAs(UnmanagedType.LPWStr)] string id, int visible);
    }

    static class Native
    {
        [DllImport("ole32.dll")] public static extern int PropVariantClear(ref PROPVARIANT pv);
        [DllImport("ole32.dll")] public static extern void CoTaskMemFree(IntPtr p);
        [DllImport("iphlpapi.dll", SetLastError = true)]
        public static extern int GetExtendedTcpTable(IntPtr table, ref int size, bool sort, int af, int tableClass, int reserved);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(int access, bool inherit, int pid);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder name, ref int size);
        [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
        [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, IntPtr extra);
        [DllImport("user32.dll")] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
        [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint mapType);
    }

    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)]
    struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public INPUTUNION u; }

    // ------------------------------------------------------------------ Audio
    static class Audio
    {
        static readonly Guid IID_IAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        static readonly Guid IID_IAudioMeterInformation = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
        static readonly Guid IID_IAudioSessionManager2 = new Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F");
        static readonly PROPERTYKEY PKEY_FriendlyName = new PROPERTYKEY(new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), 14);
        static readonly PROPERTYKEY PKEY_DeviceDesc = new PROPERTYKEY(new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), 2);
        const int CLSCTX_ALL = 23;
        const int DEVICE_STATE_ACTIVE = 1;
        static Guid ctx = Guid.Empty;

        public static IMMDeviceEnumerator Enumerator()
        {
            return (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
        }

        static T Activate<T>(IMMDevice dev, Guid iid) where T : class
        {
            object o;
            Marshal.ThrowExceptionForHR(dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o));
            return (T)o;
        }

        static string Prop(IMMDevice dev, PROPERTYKEY key)
        {
            IPropertyStore store;
            if (dev.OpenPropertyStore(0, out store) != 0) return null;
            PROPVARIANT pv;
            string s = null;
            if (store.GetValue(ref key, out pv) == 0)
            {
                if (pv.vt == 31) s = Marshal.PtrToStringUni(pv.pointerValue);
                Native.PropVariantClear(ref pv);
            }
            Marshal.ReleaseComObject(store);
            return s;
        }

        public static string DefaultId(EDataFlow flow, ERole role)
        {
            IMMDevice dev;
            var en = Enumerator();
            if (en.GetDefaultAudioEndpoint(flow, role, out dev) != 0) return null;
            string id; dev.GetId(out id);
            Marshal.ReleaseComObject(dev);
            return id;
        }

        static IMMDevice Default(EDataFlow flow)
        {
            IMMDevice dev;
            int hr = Enumerator().GetDefaultAudioEndpoint(flow, ERole.eMultimedia, out dev);
            return hr == 0 ? dev : null;
        }

        static List<object> Devices(EDataFlow flow)
        {
            var list = new List<object>();
            var en = Enumerator();
            IMMDeviceCollection col;
            if (en.EnumAudioEndpoints(flow, DEVICE_STATE_ACTIVE, out col) != 0) return list;
            string defMM = DefaultId(flow, ERole.eMultimedia);
            string defComm = DefaultId(flow, ERole.eCommunications);
            int n; col.GetCount(out n);
            for (int i = 0; i < n; i++)
            {
                IMMDevice d; col.Item(i, out d);
                string id; d.GetId(out id);
                var o = new Dictionary<string, object>();
                o["id"] = id;
                o["name"] = Prop(d, PKEY_FriendlyName) ?? id;
                o["description"] = Prop(d, PKEY_DeviceDesc);
                o["isDefault"] = id == defMM;
                o["isDefaultComm"] = id == defComm;
                list.Add(o);
                Marshal.ReleaseComObject(d);
            }
            Marshal.ReleaseComObject(col);
            return list;
        }

        static Dictionary<string, object> Endpoint(EDataFlow flow)
        {
            var dev = Default(flow);
            if (dev == null) return null;
            var o = new Dictionary<string, object>();
            try
            {
                var vol = Activate<IAudioEndpointVolume>(dev, IID_IAudioEndpointVolume);
                float v; bool m; vol.GetMasterVolumeLevelScalar(out v); vol.GetMute(out m);
                o["volume"] = Math.Round(v * 100);
                o["muted"] = m;
                var meter = Activate<IAudioMeterInformation>(dev, IID_IAudioMeterInformation);
                float p; meter.GetPeakValue(out p);
                o["peak"] = Math.Round(p, 3);
                string id; dev.GetId(out id);
                o["id"] = id;
                o["name"] = Prop(dev, PKEY_FriendlyName);
                Marshal.ReleaseComObject(vol); Marshal.ReleaseComObject(meter);
            }
            finally { Marshal.ReleaseComObject(dev); }
            return o;
        }

        public delegate void SessionVisitor(IAudioSessionControl2 s, int pid);

        static void ForEachSession(SessionVisitor visit)
        {
            var dev = Default(EDataFlow.eRender);
            if (dev == null) return;
            try
            {
                var mgr = Activate<IAudioSessionManager2>(dev, IID_IAudioSessionManager2);
                IAudioSessionEnumerator e;
                mgr.GetSessionEnumerator(out e);
                int n; e.GetCount(out n);
                for (int i = 0; i < n; i++)
                {
                    IAudioSessionControl2 s; e.GetSession(i, out s);
                    int pid; s.GetProcessId(out pid);
                    try { visit(s, pid); } finally { Marshal.ReleaseComObject(s); }
                }
                Marshal.ReleaseComObject(e); Marshal.ReleaseComObject(mgr);
            }
            finally { Marshal.ReleaseComObject(dev); }
        }

        public static string ProcessPath(int pid)
        {
            IntPtr h = Native.OpenProcess(0x1000, false, pid);
            if (h == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024); int size = sb.Capacity;
                return Native.QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : null;
            }
            finally { Native.CloseHandle(h); }
        }

        static string PrettyName(int pid, string path, string display)
        {
            if (pid == 0) return "System sounds";
            if (!string.IsNullOrEmpty(display) && !display.StartsWith("@")) return display;
            try
            {
                if (path != null)
                {
                    var vi = FileVersionInfo.GetVersionInfo(path);
                    if (!string.IsNullOrEmpty(vi.FileDescription)) return vi.FileDescription.Trim();
                }
            }
            catch { }
            try { return Process.GetProcessById(pid).ProcessName; } catch { return "PID " + pid; }
        }

        public static object State()
        {
            var sessions = new Dictionary<int, Dictionary<string, object>>();
            ForEachSession(delegate (IAudioSessionControl2 s, int pid)
            {
                int state; s.GetState(out state);
                if (state == 2) return; // expired
                var sv = (ISimpleAudioVolume)s;
                var meter = (IAudioMeterInformation)s;
                float v; bool m; float p;
                sv.GetMasterVolume(out v); sv.GetMute(out m); meter.GetPeakValue(out p);
                Dictionary<string, object> o;
                if (sessions.TryGetValue(pid, out o))
                {
                    o["peak"] = Math.Max((double)o["peak"], Math.Round(p, 3));
                    if (state == 1) o["active"] = true;
                    return;
                }
                string display; s.GetDisplayName(out display);
                string path = pid == 0 ? null : ProcessPath(pid);
                o = new Dictionary<string, object>();
                o["pid"] = pid;
                o["name"] = PrettyName(pid, path, display);
                o["process"] = path == null ? (pid == 0 ? "system" : "") : Path.GetFileNameWithoutExtension(path);
                o["path"] = path;
                o["volume"] = Math.Round(v * 100);
                o["muted"] = m;
                o["peak"] = Math.Round((double)p, 3);
                o["active"] = state == 1;
                sessions[pid] = o;
            });
            var result = new Dictionary<string, object>();
            result["output"] = Endpoint(EDataFlow.eRender);
            result["input"] = Endpoint(EDataFlow.eCapture);
            result["outputs"] = Devices(EDataFlow.eRender);
            result["inputs"] = Devices(EDataFlow.eCapture);
            result["sessions"] = new List<Dictionary<string, object>>(sessions.Values);
            return result;
        }

        public static object Levels()
        {
            var list = new List<object>();
            ForEachSession(delegate (IAudioSessionControl2 s, int pid)
            {
                float p; ((IAudioMeterInformation)s).GetPeakValue(out p);
                var o = new Dictionary<string, object>(); o["pid"] = pid; o["peak"] = Math.Round(p, 3);
                list.Add(o);
            });
            var r = new Dictionary<string, object>();
            r["sessions"] = list;
            var outDev = Default(EDataFlow.eRender);
            if (outDev != null)
            {
                var meter = Activate<IAudioMeterInformation>(outDev, IID_IAudioMeterInformation);
                float p; meter.GetPeakValue(out p); r["output"] = Math.Round(p, 3);
                Marshal.ReleaseComObject(meter); Marshal.ReleaseComObject(outDev);
            }
            var inDev = Default(EDataFlow.eCapture);
            if (inDev != null)
            {
                var meter = Activate<IAudioMeterInformation>(inDev, IID_IAudioMeterInformation);
                float p; meter.GetPeakValue(out p); r["input"] = Math.Round(p, 3);
                Marshal.ReleaseComObject(meter); Marshal.ReleaseComObject(inDev);
            }
            return r;
        }

        public static object SetSession(int pid, object volume, object muted)
        {
            int touched = 0;
            ForEachSession(delegate (IAudioSessionControl2 s, int sp)
            {
                if (sp != pid) return;
                var sv = (ISimpleAudioVolume)s;
                if (volume != null) sv.SetMasterVolume((float)Math.Max(0, Math.Min(1, Convert.ToDouble(volume) / 100.0)), ref ctx);
                if (muted != null) sv.SetMute(Convert.ToBoolean(muted), ref ctx);
                touched++;
            });
            if (touched == 0) throw new Exception("No audio session for PID " + pid);
            return touched;
        }

        public static object SetEndpoint(string flow, object volume, object muted)
        {
            var dev = Default(flow == "input" ? EDataFlow.eCapture : EDataFlow.eRender);
            if (dev == null) throw new Exception("No default " + flow + " device");
            var vol = Activate<IAudioEndpointVolume>(dev, IID_IAudioEndpointVolume);
            if (volume != null) vol.SetMasterVolumeLevelScalar((float)Math.Max(0, Math.Min(1, Convert.ToDouble(volume) / 100.0)), ref ctx);
            if (muted != null) vol.SetMute(Convert.ToBoolean(muted), ref ctx);
            Marshal.ReleaseComObject(vol); Marshal.ReleaseComObject(dev);
            return true;
        }

        public static object SetDefault(string id)
        {
            var pc = (IPolicyConfig)new PolicyConfigClientCom();
            Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, ERole.eConsole));
            Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, ERole.eMultimedia));
            Marshal.ThrowExceptionForHR(pc.SetDefaultEndpoint(id, ERole.eCommunications));
            Marshal.ReleaseComObject(pc);
            return true;
        }
    }

    // ------------------------------------------------------------------ Loopback spectrum
    class Spectrum
    {
        const int FFT = 2048;
        public volatile bool Running;
        public int Bands = 48;
        public int Fps = 30;
        Thread thread;
        readonly Action<object> emit;

        public Spectrum(Action<object> emit) { this.emit = emit; }

        public void Start(int bands, int fps)
        {
            Bands = Math.Max(8, Math.Min(128, bands));
            Fps = Math.Max(10, Math.Min(60, fps));
            if (Running) return;
            Running = true;
            thread = new Thread(Loop); thread.IsBackground = true; thread.Start();
        }

        public void Stop() { Running = false; }

        void Loop()
        {
            while (Running)
            {
                try { Capture(); }
                catch (Exception ex) { Program.Log("spectrum: " + ex.Message); }
                if (Running) Thread.Sleep(1000);
            }
        }

        void Capture()
        {
            var en = Audio.Enumerator();
            IMMDevice dev;
            Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(EDataFlow.eRender, ERole.eMultimedia, out dev));
            string devId; dev.GetId(out devId);
            Guid iid = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
            object o; Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out o));
            var client = (IAudioClient)o;
            IntPtr fmt; Marshal.ThrowExceptionForHR(client.GetMixFormat(out fmt));
            int channels = Marshal.ReadInt16(fmt, 2);
            int rate = Marshal.ReadInt32(fmt, 4);
            int bits = Marshal.ReadInt16(fmt, 14);
            int blockAlign = Marshal.ReadInt16(fmt, 12);
            Marshal.ThrowExceptionForHR(client.Initialize(0, 0x00020000, 2000000, 0, fmt, IntPtr.Zero));
            Native.CoTaskMemFree(fmt);
            Guid ciid = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
            object co; Marshal.ThrowExceptionForHR(client.GetService(ref ciid, out co));
            var cap = (IAudioCaptureClient)co;
            client.Start();

            var ring = new float[FFT]; int ringPos = 0;
            var smooth = new double[Bands];
            var window = new double[FFT];
            for (int i = 0; i < FFT; i++) window[i] = 0.5 * (1 - Math.Cos(2 * Math.PI * i / (FFT - 1)));
            var re = new double[FFT]; var im = new double[FFT];
            var sw = Stopwatch.StartNew(); long lastEmit = 0; long lastDevCheck = 0;
            int frameMs = 1000 / Fps;
            int bandsAtStart = Bands;

            try
            {
                while (Running && Bands == bandsAtStart)
                {
                    int packet;
                    while (cap.GetNextPacketSize(out packet) == 0 && packet > 0)
                    {
                        IntPtr data; int frames, flags; long p1, p2;
                        if (cap.GetBuffer(out data, out frames, out flags, out p1, out p2) != 0) break;
                        bool silent = (flags & 2) != 0;
                        for (int f = 0; f < frames; f++)
                        {
                            float sample = 0;
                            if (!silent && bits == 32)
                            {
                                for (int c = 0; c < channels; c++)
                                {
                                    var bytes = BitConverter.GetBytes(Marshal.ReadInt32(data, f * blockAlign + c * 4));
                                    sample += BitConverter.ToSingle(bytes, 0);
                                }
                                sample /= channels;
                            }
                            else if (!silent && bits == 16)
                            {
                                for (int c = 0; c < channels; c++) sample += Marshal.ReadInt16(data, f * blockAlign + c * 2) / 32768f;
                                sample /= channels;
                            }
                            ring[ringPos] = sample; ringPos = (ringPos + 1) % FFT;
                        }
                        cap.ReleaseBuffer(frames);
                    }

                    long now = sw.ElapsedMilliseconds;
                    if (now - lastEmit >= frameMs)
                    {
                        lastEmit = now;
                        double peak = 0;
                        for (int i = 0; i < FFT; i++)
                        {
                            double s = ring[(ringPos + i) % FFT];
                            peak = Math.Max(peak, Math.Abs(s));
                            re[i] = s * window[i]; im[i] = 0;
                        }
                        Fft(re, im);
                        var bands = new double[Bands];
                        double fMin = 30, fMax = Math.Min(16000, rate / 2.0);
                        for (int b = 0; b < Bands; b++)
                        {
                            double lo = fMin * Math.Pow(fMax / fMin, (double)b / Bands);
                            double hi = fMin * Math.Pow(fMax / fMin, (double)(b + 1) / Bands);
                            int i0 = Math.Max(1, (int)(lo * FFT / rate));
                            int i1 = Math.Max(i0 + 1, (int)(hi * FFT / rate));
                            double mag = 0;
                            for (int i = i0; i < i1 && i < FFT / 2; i++) mag = Math.Max(mag, Math.Sqrt(re[i] * re[i] + im[i] * im[i]));
                            // dB scale mapped to 0..1, slight tilt so highs are visible
                            double db = 20 * Math.Log10(mag / (FFT / 4.0) + 1e-9) + 6 * Math.Log((double)(b + 1)) / Math.Log(2.0) * 0.5;
                            double v = Math.Max(0, Math.Min(1, (db + 62) / 58));
                            smooth[b] = v > smooth[b] ? smooth[b] * 0.35 + v * 0.65 : smooth[b] * 0.82 + v * 0.18;
                            bands[b] = Math.Round(smooth[b], 3);
                        }
                        var ev = new Dictionary<string, object>();
                        ev["event"] = "spectrum"; ev["bands"] = bands; ev["peak"] = Math.Round(peak, 3);
                        emit(ev);
                    }
                    if (now - lastDevCheck > 1500)
                    {
                        lastDevCheck = now;
                        if (Audio.DefaultId(EDataFlow.eRender, ERole.eMultimedia) != devId) break; // device switched: restart
                    }
                    Thread.Sleep(8);
                }
            }
            finally
            {
                client.Stop();
                Marshal.ReleaseComObject(cap); Marshal.ReleaseComObject(client); Marshal.ReleaseComObject(dev);
            }
        }

        static void Fft(double[] re, double[] im)
        {
            int n = re.Length;
            for (int i = 1, j = 0; i < n; i++)
            {
                int bit = n >> 1;
                for (; (j & bit) != 0; bit >>= 1) j ^= bit;
                j ^= bit;
                if (i < j) { double t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
            }
            for (int len = 2; len <= n; len <<= 1)
            {
                double ang = -2 * Math.PI / len;
                double wr = Math.Cos(ang), wi = Math.Sin(ang);
                for (int i = 0; i < n; i += len)
                {
                    double cr = 1, ci = 0;
                    for (int k = 0; k < len / 2; k++)
                    {
                        int a = i + k, b = i + k + len / 2;
                        double ur = re[a], ui = im[a];
                        double vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
                        re[a] = ur + vr; im[a] = ui + vi; re[b] = ur - vr; im[b] = ui - vi;
                        double ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------ Keyboard
    static class Keys
    {
        static readonly Dictionary<string, int> Map = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
        static readonly HashSet<int> Extended = new HashSet<int> { 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E, 0x5B, 0x5C, 0x6F, 0x90, 0xA3, 0xA5,
            0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB2, 0xB3 };

        static Keys()
        {
            Map["ctrl"] = 0x11; Map["control"] = 0x11; Map["shift"] = 0x10; Map["alt"] = 0x12; Map["win"] = 0x5B; Map["meta"] = 0x5B; Map["super"] = 0x5B; Map["cmd"] = 0x5B;
            Map["enter"] = 0x0D; Map["return"] = 0x0D; Map["esc"] = 0x1B; Map["escape"] = 0x1B; Map["tab"] = 0x09; Map["space"] = 0x20;
            Map["backspace"] = 0x08; Map["delete"] = 0x2E; Map["del"] = 0x2E; Map["insert"] = 0x2D; Map["home"] = 0x24; Map["end"] = 0x23;
            Map["pageup"] = 0x21; Map["pagedown"] = 0x22; Map["up"] = 0x26; Map["down"] = 0x28; Map["left"] = 0x25; Map["right"] = 0x27;
            Map["printscreen"] = 0x2C; Map["prtsc"] = 0x2C; Map["capslock"] = 0x14; Map["numlock"] = 0x90; Map["scrolllock"] = 0x91; Map["pause"] = 0x13;
            Map["volumeup"] = 0xAF; Map["volumedown"] = 0xAE; Map["volumemute"] = 0xAD; Map["mute"] = 0xAD;
            Map["playpause"] = 0xB3; Map["mediaplaypause"] = 0xB3; Map["nexttrack"] = 0xB0; Map["medianext"] = 0xB0; Map["prevtrack"] = 0xB1; Map["mediaprev"] = 0xB1; Map["mediastop"] = 0xB2;
            Map["plus"] = 0xBB; Map["minus"] = 0xBD; Map["comma"] = 0xBC; Map["period"] = 0xBE; Map["slash"] = 0xBF; Map["backquote"] = 0xC0; Map["grave"] = 0xC0;
            Map["semicolon"] = 0xBA; Map["quote"] = 0xDE; Map["bracketleft"] = 0xDB; Map["bracketright"] = 0xDD; Map["backslash"] = 0xDC; Map["apps"] = 0x5D; Map["menu"] = 0x5D;
            for (int i = 1; i <= 24; i++) Map["f" + i] = 0x70 + i - 1;
            for (char c = 'a'; c <= 'z'; c++) Map[c.ToString()] = (int)char.ToUpper(c);
            for (char c = '0'; c <= '9'; c++) Map[c.ToString()] = (int)c;
            for (int i = 0; i <= 9; i++) Map["num" + i] = 0x60 + i;
        }

        static INPUT Key(int vk, bool up)
        {
            var inp = new INPUT(); inp.type = 1;
            inp.u.ki.wVk = (ushort)vk;
            inp.u.ki.wScan = (ushort)Native.MapVirtualKey((uint)vk, 0);
            inp.u.ki.dwFlags = (uint)((up ? 2 : 0) | (Extended.Contains(vk) ? 1 : 0));
            return inp;
        }

        // "ctrl+shift+esc", "win+shift+s", "playpause". Sequences separated by spaces or commas: "ctrl+c, ctrl+v"
        public static object Send(string combos)
        {
            foreach (var combo in combos.Split(new[] { ' ', ',' }, StringSplitOptions.RemoveEmptyEntries))
            {
                var parts = combo.Split('+');
                var vks = new List<int>();
                foreach (var p in parts)
                {
                    int vk;
                    if (!Map.TryGetValue(p.Trim(), out vk)) throw new Exception("Unknown key: " + p);
                    vks.Add(vk);
                }
                var inputs = new List<INPUT>();
                foreach (var vk in vks) inputs.Add(Key(vk, false));
                for (int i = vks.Count - 1; i >= 0; i--) inputs.Add(Key(vks[i], true));
                Native.SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
                Thread.Sleep(40);
            }
            return true;
        }

        public static object Type(string text)
        {
            var inputs = new List<INPUT>();
            foreach (char c in text)
            {
                for (int up = 0; up < 2; up++)
                {
                    var inp = new INPUT(); inp.type = 1;
                    inp.u.ki.wScan = c; inp.u.ki.dwFlags = (uint)(4 | (up == 1 ? 2 : 0)); // KEYEVENTF_UNICODE
                    inputs.Add(inp);
                }
            }
            Native.SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
            return true;
        }
    }

    // ------------------------------------------------------------------ TCP owner lookup
    static class Tcp
    {
        static int Port(int raw) { return ((raw & 0xFF) << 8) | ((raw >> 8) & 0xFF); }

        // Returns the PID owning the client side of a loopback connection (clientPort -> serverPort).
        public static int OwnerPid(int clientPort, int serverPort)
        {
            foreach (int af in new[] { 2, 23 })
            {
                int size = 0;
                Native.GetExtendedTcpTable(IntPtr.Zero, ref size, false, af, 5, 0);
                IntPtr buf = Marshal.AllocHGlobal(size);
                try
                {
                    if (Native.GetExtendedTcpTable(buf, ref size, false, af, 5, 0) != 0) continue;
                    int n = Marshal.ReadInt32(buf);
                    int rowSize = af == 2 ? 24 : 56;
                    for (int i = 0; i < n; i++)
                    {
                        IntPtr row = IntPtr.Add(buf, 4 + i * rowSize);
                        int lp, rp, pid;
                        if (af == 2) { lp = Port(Marshal.ReadInt32(row, 8)); rp = Port(Marshal.ReadInt32(row, 16)); pid = Marshal.ReadInt32(row, 20); }
                        else { lp = Port(Marshal.ReadInt32(row, 20)); rp = Port(Marshal.ReadInt32(row, 44)); pid = Marshal.ReadInt32(row, 52); }
                        if (lp == clientPort && rp == serverPort) return pid;
                    }
                }
                finally { Marshal.FreeHGlobal(buf); }
            }
            return -1;
        }
    }

    // ------------------------------------------------------------------ Icons
    static class Icons
    {
        public static string FromFile(string path, int size)
        {
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) return null;
            using (var icon = Icon.ExtractAssociatedIcon(path))
            {
                if (icon == null) return null;
                using (var bmp = icon.ToBitmap())
                using (var scaled = new Bitmap(size, size))
                using (var g = Graphics.FromImage(scaled))
                using (var ms = new MemoryStream())
                {
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.DrawImage(bmp, 0, 0, size, size);
                    scaled.Save(ms, ImageFormat.Png);
                    return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
                }
            }
        }
    }

    // ------------------------------------------------------------------ Main loop
    static class Program
    {
        static readonly object writeLock = new object();
        static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
        static Spectrum spectrum;
        static int pending;

        public static void Log(string s)
        {
            lock (writeLock) { Console.Error.WriteLine(s); Console.Error.Flush(); }
        }

        static void Write(object o)
        {
            string line = json.Serialize(o);
            lock (writeLock) { Console.Out.WriteLine(line); Console.Out.Flush(); }
        }

        static string cmdName(Dictionary<string, object> r) { object c; return r.TryGetValue("cmd", out c) ? (string)c : "?"; }

        static object Arg(Dictionary<string, object> req, string key)
        {
            object v; return req.TryGetValue(key, out v) ? v : null;
        }

        static object Handle(Dictionary<string, object> req)
        {
            string cmd = (string)req["cmd"];
            switch (cmd)
            {
                case "ping": return "pong";
                case "audio.state": return Audio.State();
                case "audio.levels": return Audio.Levels();
                case "audio.setSession": return Audio.SetSession(Convert.ToInt32(Arg(req, "pid")), Arg(req, "volume"), Arg(req, "muted"));
                case "audio.setEndpoint": return Audio.SetEndpoint((string)Arg(req, "flow") ?? "output", Arg(req, "volume"), Arg(req, "muted"));
                case "audio.setDefault": return Audio.SetDefault((string)Arg(req, "deviceId"));
                case "spectrum.start":
                    spectrum.Start(Arg(req, "bands") == null ? 48 : Convert.ToInt32(Arg(req, "bands")), Arg(req, "fps") == null ? 30 : Convert.ToInt32(Arg(req, "fps")));
                    return true;
                case "spectrum.stop": spectrum.Stop(); return true;
                case "keys.send": return Keys.Send((string)Arg(req, "keys"));
                case "keys.type": return Keys.Type((string)Arg(req, "text"));
                case "tcp.owner":
                    {
                        int pid = Tcp.OwnerPid(Convert.ToInt32(Arg(req, "clientPort")), Convert.ToInt32(Arg(req, "serverPort")));
                        var o = new Dictionary<string, object>();
                        o["pid"] = pid; o["path"] = pid > 0 ? Audio.ProcessPath(pid) : null;
                        return o;
                    }
                case "icon.file": return Icons.FromFile((string)Arg(req, "path"), Arg(req, "size") == null ? 64 : Convert.ToInt32(Arg(req, "size")));
                case "icon.pid": return Icons.FromFile(Audio.ProcessPath(Convert.ToInt32(Arg(req, "pid"))), Arg(req, "size") == null ? 64 : Convert.ToInt32(Arg(req, "size")));
                default: throw new Exception("Unknown command: " + cmd);
            }
        }

        [MTAThread]
        static void Main()
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = new UTF8Encoding(false);
            spectrum = new Spectrum(Write);
            Write(new Dictionary<string, object> { { "event", "ready" } });
            string line;
            while ((line = Console.In.ReadLine()) != null)
            {
                if (line.Trim().Length == 0) continue;
                Dictionary<string, object> req = null;
                try { req = json.Deserialize<Dictionary<string, object>>(line); }
                catch (Exception ex) { Log("bad json: " + ex.Message); continue; }
                var captured = req;
                Interlocked.Increment(ref pending);
                // Run each request on the pool so a slow call never blocks the pipe.
                ThreadPool.QueueUserWorkItem(delegate
                {
                    var resp = new Dictionary<string, object>();
                    resp["id"] = Arg(captured, "id");
                    try { resp["ok"] = true; resp["result"] = Handle(captured); }
                    catch (Exception ex) { resp["ok"] = false; resp["error"] = ex.Message; Log(cmdName(captured) + ": " + ex.ToString()); }
                    Write(resp);
                    Interlocked.Decrement(ref pending);
                });
            }
            // stdin closed (parent exited): finish in-flight work, then quit.
            for (int i = 0; i < 100 && Thread.VolatileRead(ref pending) > 0; i++) Thread.Sleep(50);
            spectrum.Stop();
        }
    }
}
