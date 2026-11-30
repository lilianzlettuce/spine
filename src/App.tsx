import {
  createBrowserRouter,
  NavLink,
  Navigate,
  Outlet,
  RouterProvider,
} from "react-router";
import { CanvasView as BoneCanvasView } from "./components/tools/bone/CanvasView.tsx";
import { Controls as BoneControls } from "./components/tools/bone/Controls.tsx";
import { CanvasView as FleshCanvasView } from "./components/tools/flesh/CanvasView.tsx";
import { Controls as FleshControls } from "./components/tools/flesh/Controls.tsx";
import { CanvasView as InkCanvasView } from "./components/tools/ink/CanvasView.tsx";
import { Controls as InkControls } from "./components/tools/ink/Controls.tsx";
import { CanvasView as SegmentedCanvasView } from "./components/tools/segmented/CanvasView.tsx";
import { Controls as SegmentedControls } from "./components/tools/segmented/Controls.tsx";

function ToolPage({
  controls: Controls,
  canvas: CanvasView,
}: {
  controls: React.ComponentType;
  canvas: React.ComponentType;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <Controls />
      <main className="stage min-h-0">
        <CanvasView />
      </main>
    </div>
  );
}

const tools = [
  {
    path: "bone",
    label: "Bone",
    controls: BoneControls,
    canvas: BoneCanvasView,
  },
  {
    path: "flesh",
    label: "Flesh",
    controls: FleshControls,
    canvas: FleshCanvasView,
  },
  { path: "ink", label: "Ink", controls: InkControls, canvas: InkCanvasView },
  {
    path: "segmented",
    label: "Segmented",
    controls: SegmentedControls,
    canvas: SegmentedCanvasView,
  },
];

function AppLayout() {
  return (
    <div className="flex min-h-full flex-col sm:flex-row">
      <nav
        aria-label="Drawing tools"
        className="flex flex-row items-center gap-1 border-b border-zinc-200 bg-black p-0 sm:w-32 sm:flex-col sm:border-b-0 sm:border-r"
      >
        {tools.map(({ path, label }) => (
          <NavLink
            key={path}
            to={`/${path}`}
            title={label}
            className={({ isActive }) =>
              `flex items-center justify-center px-4 py-0.5 text-xs sm:w-full ${
                isActive ? "bg-white text-black" : "text-white"
              }`
            }
          >
            {({ isActive }) => (
              <div>
                <span className={isActive ? "inline" : "hidden"}>{"-> "}</span>
                {label}
              </div>
            )}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/bone" replace /> },
      ...tools.map(({ path, controls, canvas }) => ({
        path,
        element: <ToolPage controls={controls} canvas={canvas} />,
      })),
      { path: "*", element: <Navigate to="/bone" replace /> },
    ],
  },
]);

function App() {
  return <RouterProvider router={router} />;
}

export default App;
