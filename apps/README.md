# Application entry points

The desktop and mobile applications use the same offline editor from
`studio`. The build script copies the editor and engine into `dist`.
Electron serves that directory in its sandboxed renderer. Capacitor copies
the same directory into each native mobile project during sync.

The CLI imports the modeling engine directly and can run without Electron,
Capacitor, or a graphical session.
