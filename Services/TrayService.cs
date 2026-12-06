using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using SideScreen.Models;

namespace SideScreen.Services;

public sealed class TrayService : IDisposable
{
    private readonly NotifyIcon _notifyIcon;
    private readonly ToolStripMenuItem _toggleDisplayItem;
    private readonly ToolStripMenuItem _clickThroughItem;
    private readonly ToolStripMenuItem _profilesMenu;
    private readonly Icon _icon;

    public event Action? OpenStudioRequested;
    public event Action? ToggleDisplayRequested;
    public event Action? ToggleClickThroughRequested;
    public event Action<int>? StepPageRequested;
    public event Action<string>? SelectProfileRequested;
    public event Action? ExitRequested;

    public TrayService()
    {
        _icon = CreateAppIcon();

        var menu = new ContextMenuStrip
        {
            ShowImageMargin = false
        };

        var openItem = new ToolStripMenuItem("Open SideScreen Studio");
        openItem.Font = new Font(openItem.Font, FontStyle.Bold);
        openItem.Click += (_, _) => OpenStudioRequested?.Invoke();

        _toggleDisplayItem = new ToolStripMenuItem("Toggle Case Display");
        _toggleDisplayItem.Click += (_, _) => ToggleDisplayRequested?.Invoke();

        _clickThroughItem = new ToolStripMenuItem("Click-Through Mode");
        _clickThroughItem.Click += (_, _) => ToggleClickThroughRequested?.Invoke();

        var prevPageItem = new ToolStripMenuItem("Previous Page (Ctrl+Alt+←)");
        prevPageItem.Click += (_, _) => StepPageRequested?.Invoke(-1);

        var nextPageItem = new ToolStripMenuItem("Next Page (Ctrl+Alt+→)");
        nextPageItem.Click += (_, _) => StepPageRequested?.Invoke(1);

        _profilesMenu = new ToolStripMenuItem("Switch Profile");

        var exitItem = new ToolStripMenuItem("Exit SideScreen");
        exitItem.Click += (_, _) => ExitRequested?.Invoke();

        menu.Items.Add(openItem);
        menu.Items.Add(_toggleDisplayItem);
        menu.Items.Add(_clickThroughItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(prevPageItem);
        menu.Items.Add(nextPageItem);
        menu.Items.Add(_profilesMenu);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(exitItem);

        _notifyIcon = new NotifyIcon
        {
            Icon = _icon,
            Text = "SideScreen",
            Visible = true,
            ContextMenuStrip = menu
        };
        _notifyIcon.DoubleClick += (_, _) => OpenStudioRequested?.Invoke();
    }

    public void RefreshState(bool isDisplayActive, bool clickThrough, IReadOnlyList<ScreenProfile> profiles, string activeProfileId)
    {
        _toggleDisplayItem.Text = isDisplayActive ? "Hide Case Display" : "Launch Case Display";
        _clickThroughItem.Checked = clickThrough;

        _profilesMenu.DropDownItems.Clear();
        foreach (var profile in profiles)
        {
            var item = new ToolStripMenuItem(profile.Name)
            {
                Checked = profile.Id == activeProfileId
            };
            var id = profile.Id;
            item.Click += (_, _) => SelectProfileRequested?.Invoke(id);
            _profilesMenu.DropDownItems.Add(item);
        }
    }

    private static Icon CreateAppIcon()
    {
        using var bmp = new Bitmap(32, 32);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;

        using var bgBrush = new LinearGradientBrush(
            new Rectangle(0, 0, 32, 32),
            Color.FromArgb(14, 165, 233),
            Color.FromArgb(168, 85, 247),
            45f);
        using var path = RoundedRect(new Rectangle(2, 2, 28, 28), 7);
        g.FillPath(bgBrush, path);

        using var innerBrush = new SolidBrush(Color.FromArgb(15, 23, 42));
        using var innerPath = RoundedRect(new Rectangle(5, 5, 22, 22), 4);
        g.FillPath(innerBrush, innerPath);

        using var accentPen = new Pen(Color.FromArgb(56, 189, 248), 2.5f);
        g.DrawArc(accentPen, 9, 9, 14, 14, 140, 260);

        return Icon.FromHandle(bmp.GetHicon());
    }

    private static GraphicsPath RoundedRect(Rectangle bounds, int radius)
    {
        var d = radius * 2;
        var path = new GraphicsPath();
        path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
        path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
        path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
        path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public void Dispose()
    {
        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
        _icon.Dispose();
    }
}
