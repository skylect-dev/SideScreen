using System.Threading;
using System.Windows;
using SideScreen.Services;

namespace SideScreen;

public partial class App : System.Windows.Application
{
    private Mutex? _singleInstanceMutex;
    private EventWaitHandle? _showStudioSignal;
    private AppCoordinator? _coordinator;

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        _singleInstanceMutex = new Mutex(true, @"Local\SideScreen_SingleInstance", out var isFirstInstance);
        _showStudioSignal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\SideScreen_ShowStudio");

        if (!isFirstInstance)
        {
            _showStudioSignal.Set();
            Shutdown();
            return;
        }

        // Listen for second-instance launches to surface Studio
        _ = Task.Run(() =>
        {
            while (_showStudioSignal is not null)
            {
                if (_showStudioSignal.WaitOne())
                {
                    Dispatcher.BeginInvoke(() => _coordinator?.ShowStudio());
                }
            }
        });

        var launchedAtStartup = e.Args.Any(a => string.Equals(a, "--startup", StringComparison.OrdinalIgnoreCase));

        _coordinator = new AppCoordinator();
        if (!_coordinator.Start(launchedAtStartup))
        {
            Shutdown();
            return;
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _coordinator?.Dispose();
        _showStudioSignal?.Dispose();
        _showStudioSignal = null;
        _singleInstanceMutex?.Dispose();
        base.OnExit(e);
    }
}
