import { BeamsBackground } from "./ui/beams-background";

export function DashboardLayout({ children }) {
    return (
        <div style={{ position: "relative", minHeight: "100vh", backgroundColor: "#000000", width: "100%" }}>
            <div style={{ position: "fixed", top: 0, bottom: 0, left: 0, right: 0, zIndex: 0 }}>
                <BeamsBackground intensity="subtle" />
            </div>
            <div style={{ position: "relative", zIndex: 10, width: "100%", minHeight: "100vh" }}>
                {children}
            </div>
        </div>
    );
}
