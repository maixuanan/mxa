using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

sealed class LoginForm : Form
{
    readonly TextBox id = new TextBox();
    readonly TextBox password = new TextBox { UseSystemPasswordChar = true };
    readonly CheckBox save = new CheckBox { Text = "Lưu mật khẩu cho tài khoản Windows này" };
    readonly CheckBox shared = new CheckBox { Text = "Dùng mật khẩu chung cho các ID" };
    readonly CheckBox console = new CheckBox { Text = "Tự chọn phiên Console", Checked = true };
    readonly Label status = new Label { AutoEllipsis = true };
    readonly string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AnyDeskPasswordTool");

    LoginForm()
    {
        Text = "AnyDesk Login";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        Font = new Font("Segoe UI", 10);
        AutoScaleMode = AutoScaleMode.Font;
        ClientSize = new Size(465, 326);

        Add(new Label { Text = "ID AnyDesk" }, 20, 15, 425, 24);
        Add(id, 20, 40, 425, 28);
        Add(new Label { Text = "Mật khẩu Unattended Access" }, 20, 79, 425, 24);
        Add(password, 20, 104, 425, 28);
        Add(shared, 20, 139, 425, 26);
        Add(save, 20, 167, 425, 26);
        Add(console, 20, 194, 425, 26);
        shared.Checked = File.Exists(Path.Combine(folder, "shared.txt"));
        var connect = new Button { Text = "Kết nối" };
        var forget = new Button { Text = "Xóa mật khẩu đã lưu" };
        Add(connect, 20, 239, 130, 34);
        Add(forget, 163, 239, 282, 34);
        Add(status, 20, 285, 425, 25);
        Action updateMode = () =>
        {
            save.Text = shared.Checked ? "Lưu mật khẩu chung cho tài khoản Windows này" : "Lưu mật khẩu cho ID này";
            forget.Text = shared.Checked ? "Xóa mật khẩu chung đã lưu" : "Xóa mật khẩu đã lưu cho ID này";
            status.Text = "";
        };
        shared.CheckedChanged += (sender, args) => updateMode();
        updateMode();
        AcceptButton = connect;
        connect.Click += (sender, args) => Run(Connect);
        forget.Click += (sender, args) => Run(Forget);
        id.TextChanged += (sender, args) => status.Text = "";
    }

    void Add(Control control, int x, int y, int width, int height)
    {
        control.SetBounds(x, y, width, height);
        Controls.Add(control);
    }

    void Run(Action action)
    {
        try { action(); }
        catch (Exception error)
        {
            MessageBox.Show(this, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    string DeviceId()
    {
        string normalized = Regex.Replace(id.Text, @"\s", "");
        if (!Regex.IsMatch(normalized, @"\A[0-9]{6,15}\z"))
            throw new InvalidOperationException("Nhập ID AnyDesk dạng số.");
        return normalized;
    }

    static string TransformPassword(string value, bool encrypt)
    {
        byte[] input = encrypt ? Encoding.Unicode.GetBytes(value) :
            Enumerable.Range(0, value.Length / 2).Select(i => Convert.ToByte(value.Substring(i * 2, 2), 16)).ToArray();
        byte[] output = null;
        try
        {
            output = encrypt ? ProtectedData.Protect(input, null, DataProtectionScope.CurrentUser) :
                ProtectedData.Unprotect(input, null, DataProtectionScope.CurrentUser);
            return encrypt ? BitConverter.ToString(output).Replace("-", "") : Encoding.Unicode.GetString(output);
        }
        finally
        {
            Array.Clear(input, 0, input.Length);
            if (output != null) Array.Clear(output, 0, output.Length);
        }
    }

    string PasswordFile(string device)
    {
        return Path.Combine(folder, shared.Checked ? "shared.txt" : device + ".txt");
    }

    string ConnectionArguments(string device)
    {
        return device + (console.Checked ? "/" : "") + " --with-password";
    }

    void Connect()
    {
        string device = DeviceId();
        string file = PasswordFile(device);
        bool entered = password.TextLength > 0;
        if (!entered && !File.Exists(file))
            throw new InvalidOperationException("Nhập mật khẩu Unattended Access cho ID này.");
        string secret = entered ? password.Text : TransformPassword(File.ReadAllText(file).Trim(), false);
        if (secret.IndexOfAny(new[] { '\r', '\n' }) >= 0)
            throw new InvalidOperationException("Mật khẩu không được chứa ký tự xuống dòng.");

        string[] paths = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"AnyDesk\AnyDesk.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"AnyDesk\AnyDesk.exe"),
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "AnyDesk.exe")
        };
        string anyDesk = paths.FirstOrDefault(File.Exists);
        if (anyDesk == null) throw new FileNotFoundException("Không tìm thấy AnyDesk.exe.");

        var options = new ProcessStartInfo(anyDesk, ConnectionArguments(device)) {
            UseShellExecute = false, RedirectStandardInput = true
        };
        using (Process process = Process.Start(options))
        using (StreamWriter input = process.StandardInput)
            input.WriteLine(secret);

        password.Clear();
        status.Text = "Đã gửi yêu cầu. Xem kết quả trong AnyDesk.";
        if (entered && save.Checked)
        {
            Directory.CreateDirectory(folder);
            File.WriteAllText(file, TransformPassword(secret, true));
        }
    }

    void Forget()
    {
        string file = PasswordFile(shared.Checked ? null : DeviceId());
        if (!File.Exists(file))
        {
            status.Text = shared.Checked ? "Chưa có mật khẩu chung đã lưu." : "ID này chưa có mật khẩu lưu.";
            return;
        }
        File.Delete(file);
        status.Text = "Đã xóa mật khẩu đã lưu.";
    }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var form = new LoginForm())
        {
            if (args.Length == 1 && args[0] == "--check")
            {
                form.id.Text = "123 456 789";
                if (form.ConnectionArguments(form.DeviceId()) != "123456789/ --with-password") return 1;
                form.console.Checked = false;
                if (form.ConnectionArguments(form.DeviceId()) != "123456789 --with-password") return 1;
                form.shared.Checked = true;
                if (form.PasswordFile("123456789") != form.PasswordFile("987654321")) return 1;
                form.shared.Checked = false;
                if (form.PasswordFile("123456789") == form.PasswordFile("987654321")) return 1;
                return form.DeviceId() == "123456789" && form.password.UseSystemPasswordChar && form.AcceptButton != null ? 0 : 1;
            }
            if (args.Length > 0)
            {
                const string scheme = "gamenet-anydesk:";
                if (args.Length != 1 || !args[0].StartsWith(scheme, StringComparison.OrdinalIgnoreCase)) return 2;
                string address = args[0].Substring(scheme.Length);
                if (!System.Text.RegularExpressions.Regex.IsMatch(address, @"\A[0-9]{7,12}\z")) return 2;
                form.id.Text = address;
            }
            Application.Run(form);
        }
        return 0;
    }
}

