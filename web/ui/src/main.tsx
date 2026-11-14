import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import "./styles.css";
import Shell from "./components/Shell";
import Login from "./pages/Login";
import Queue from "./pages/Queue";
import OnCall from "./pages/OnCall";
import Incidents from "./pages/Incidents";
import IncidentDetail from "./pages/IncidentDetail";
import Me from "./pages/Me";
import Schedules from "./pages/Schedules";
import ScheduleEdit from "./pages/ScheduleEdit";
import Policies from "./pages/Policies";
import PolicyEdit from "./pages/PolicyEdit";
import Users from "./pages/Users";
import Teams from "./pages/Teams";
import Silences from "./pages/Silences";
import Integrations from "./pages/Integrations";
import Deliveries from "./pages/Deliveries";
import Reports from "./pages/Reports";
import Import from "./pages/Import";

const qc = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Navigate to="/queue" replace />} />
            <Route path="/queue" element={<Queue />} />
            <Route path="/oncall" element={<OnCall />} />
            <Route path="/incidents" element={<Incidents />} />
            <Route path="/incidents/:id" element={<IncidentDetail />} />
            <Route path="/me" element={<Me />} />
            <Route path="/schedules" element={<Schedules />} />
            <Route path="/schedules/:id" element={<ScheduleEdit />} />
            <Route path="/policies" element={<Policies />} />
            <Route path="/policies/:id" element={<PolicyEdit />} />
            <Route path="/users" element={<Users />} />
            <Route path="/teams" element={<Teams />} />
            <Route path="/silences" element={<Silences />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/deliveries" element={<Deliveries />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/import" element={<Import />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);
