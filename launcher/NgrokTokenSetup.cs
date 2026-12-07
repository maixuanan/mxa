using System;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

static class NgrokTokenSetup
{
    static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GameNetWeb");

    static void Save(string value, string path)
    {
        Directory.CreateDirectory(Folder);
        byte[] bytes = Encoding.Unicode.GetBytes(value);
        try
        {
            byte[] encrypted = ProtectedData.Protect(bytes, null, DataProtectionScope.CurrentUser);
            File.WriteAllText(path, BitConverter.ToString(encrypted).Replace("-", ""), Encoding.ASCII);
        }
        finally { Array.Clear(bytes, 0, bytes.Length); }
    }

    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--check")
        {
            string path = Path.Combine(Folder, "probe-" + Guid.NewGuid().ToString("N"));
            try
            {
                const string sample = "synthetic_test_value_123";
                Save(sample, path);
                string hex = File.ReadAllText(path);
                byte[] encrypted = new byte[hex.Length / 2];
                for (int i = 0; i < encrypted.Length; i++)
                    encrypted[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16);
                return Encoding.Unicode.GetString(ProtectedData.Unprotect(encrypted, null,
                    DataProtectionScope.CurrentUser)) == sample ? 0 : 1;
            }
            finally { if (File.Exists(path)) File.Delete(path); }
        }
        Application.EnableVisualStyles();
        using (var form = new Form { Text = "Game Net - Luu ma ngrok (moi)",
            ClientSize = new Size(450, 130), StartPosition = FormStartPosition.CenterScreen, TopMost = true })
        {
            var label = new Label { Text = "Dan rieng ma ngrok moi bang Ctrl+V.", AutoSize = true, Location = new Point(15, 15) };
            var field = new TextBox { UseSystemPasswordChar = true, Location = new Point(15, 40), Width = 415 };
            var save = new Button { Text = "Luu ma", Location = new Point(330, 78), Width = 100 };
            form.Controls.AddRange(new Control[] { label, field, save });
            form.AcceptButton = save;
            save.Click += (sender, e) =>
            {
                string value = field.Text.Trim();
                if (!Regex.IsMatch(value, @"\A[A-Za-z0-9_-]{20,}\z"))
                {
                    MessageBox.Show(form, "Hay dan rieng ma, khong dan ca cau lenh.", "Game Net");
                    return;
                }
                try
                {
                    Save(value, Path.Combine(Folder, "ngrok-token.dpapi"));
                    field.Clear();
                    MessageBox.Show(form, "Da luu ma ngrok.", "Game Net");
                    form.Close();
                }
                catch (Exception ex)
                {
                    MessageBox.Show(form, "Khong luu duoc ma: " + ex.GetType().Name
                        + " (0x" + ex.HResult.ToString("X8") + ")", "Game Net");
                }
            };
            Application.Run(form);
        }
        return 0;
    }
}
