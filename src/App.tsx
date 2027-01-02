import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { AdminRoute } from './components/AdminRoute';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RecordingIndicator } from './components/videos/RecordingIndicator';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { ConnectMachinePage } from './pages/ConnectMachinePage';
import { DesktopConnectPage } from './pages/DesktopConnectPage';
import { DevicesPage } from './pages/DevicesPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { MetricsPage } from './pages/MetricsPage';
import { CloudPage } from './pages/CloudPage';
import { LogsPage } from './pages/LogsPage';
import { BoardRoute } from './pages/BoardRoute';
import { GoalsPage } from './pages/GoalsPage';
import { IdeasPage } from './pages/IdeasPage';
import { IdeaPage } from './pages/IdeaPage';
import { NewsPage } from './pages/NewsPage';
import { ComputerChatsPage } from './pages/ComputerChatsPage';
import { ChatbotSettingsPage } from './pages/ChatbotSettingsPage';
import { ChatbotTestingPage } from './pages/ChatbotTestingPage';
import { DiagramsHubPage } from './pages/DiagramsHubPage';
import { WorkflowsHubPage } from './pages/WorkflowsHubPage';
import { DownloadPage } from './pages/DownloadPage';
import { ExtensionLabPage } from './pages/ExtensionLabPage';
import { MobileEvidenceUploadPage } from './pages/MobileEvidenceUploadPage';
import { LoginPage } from './pages/LoginPage';
import { McpToolsSettingsPage } from './pages/McpToolsSettingsPage';
import { AgentModelsSettingsPage } from './pages/AgentModelsSettingsPage';
import { StorageSettingsPage } from './pages/StorageSettingsPage';
import { OrganizationActivityPage } from './pages/OrganizationActivityPage';
import { OrganizationProjectsPage } from './pages/OrganizationProjectsPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { ProjectDiagramEditorPage } from './pages/ProjectDiagramEditorPage';
import { ProjectDiagramsPage } from './pages/ProjectDiagramsPage';
import { ProjectDesignAuditPage } from './pages/ProjectDesignAuditPage';
import { DesignsHubPage } from './pages/DesignsHubPage';
import { ProductHubPage } from './pages/ProductHubPage';
// Lazy so paper.js (path booleans) ships only with the editor route.
const DesignRenderSurface = lazy(() =>
  import('./components/design/DesignRenderSurface').then((m) => ({ default: m.DesignRenderSurface })),
);
// Lazy so the anonymous /p/:token viewer loads only its own chunk.
const PresentationViewPage = lazy(() =>
  import('./pages/PresentationViewPage').then((m) => ({ default: m.PresentationViewPage })),
);
const ProjectWorkflowsPage = lazy(() => import('./pages/ProjectWorkflowsPage'));
const ProjectDesignEditorPage = lazy(() =>
  import('./pages/ProjectDesignEditorPage').then((m) => ({ default: m.ProjectDesignEditorPage })),
);
import { ProjectWireframePreviewPage } from './pages/ProjectWireframePreviewPage';
import { ProjectWireframesPage } from './pages/ProjectWireframesPage';
import { DiscussionPage } from './pages/DiscussionPage';
import { ProjectVideoEditorPage } from './pages/ProjectVideoEditorPage';
import { ProjectVideosPage } from './pages/ProjectVideosPage';
import { VideosHubPage } from './pages/VideosHubPage';
import { WireframesHubPage } from './pages/WireframesHubPage';
import { NamesHubPage } from './pages/NamesHubPage';
import { NameSessionPage } from './pages/NameSessionPage';
import { SeoHubPage } from './pages/SeoHubPage';
import { ProjectSeoPage } from './pages/ProjectSeoPage';
import { ProjectProductPage } from './pages/ProjectProductPage';
import { ProjectDocumentationPage } from './pages/ProjectDocumentationPage';
import { SkillLibraryPage } from './pages/SkillLibraryPage';
import { RefreshControl } from './components/skill-library/RefreshControl';
import { AgentAccess } from './components/skill-library/AgentAccess';
import { EntryDetails } from './components/skill-library/EntryDetails';
import { SeoSitePage } from './pages/SeoSitePage';
import { SeoSettingsPage } from './pages/SeoSettingsPage';
import { ProjectQaInfoPage } from './pages/ProjectQaInfoPage';
import { ProjectTasksPage } from './pages/ProjectTasksPage';

function LegacyNameSessionRedirect() {
  const { sessionId } = useParams();
  return <Navigate to={sessionId ? `/names/${sessionId}` : '/names'} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/qa/mobile-upload" element={<MobileEvidenceUploadPage />} />
            <Route path="/design-render" element={<Suspense fallback={null}><DesignRenderSurface /></Suspense>} />
            <Route path="/p/:token" element={<Suspense fallback={null}><PresentationViewPage /></Suspense>} />
            <Route
              element={
                <>
                  <ProtectedRoute />
                  <RecordingIndicator />
                </>
              }
            >
              <Route path="/desktop/connect" element={<DesktopConnectPage />} />
              <Route path="/connect-machine" element={<ConnectMachinePage />} />
              <Route path="/discuss/:id" element={<DiscussionPage />} />
              <Route
                path="/organizations/:orgId/projects/:projectId/diagrams/:diagramId"
                element={
                  <WorkspaceProvider>
                    <ProjectDiagramEditorPage />
                  </WorkspaceProvider>
                }
              />
              <Route
                path="/organizations/:orgId/projects/:projectId/wireframes/:wireframeId"
                element={
                  <WorkspaceProvider>
                    <ProjectWireframePreviewPage />
                  </WorkspaceProvider>
                }
              />
              <Route
                path="/organizations/:orgId/projects/:projectId/design"
                element={
                  <WorkspaceProvider>
                    <Suspense fallback={<p className="status-message">Loading design...</p>}>
                      <ProjectDesignEditorPage />
                    </Suspense>
                  </WorkspaceProvider>
                }
              />
              <Route
                path="/organizations/:orgId/projects/:projectId/videos/:videoId"
                element={
                  <WorkspaceProvider>
                    <ProjectVideoEditorPage />
                  </WorkspaceProvider>
                }
              />
              <Route
                element={
                  <WorkspaceProvider>
                    <Layout />
                  </WorkspaceProvider>
                }
              >
                <Route path="/chat" element={<Navigate to="/board" replace />} />
                <Route path="/board" element={<BoardRoute />} />
                <Route path="/goals" element={<GoalsPage />} />
                <Route path="/ideas" element={<IdeasPage />} />
                <Route path="/ideas/:id" element={<IdeaPage />} />
                <Route path="/news" element={<NewsPage />} />
                <Route path="/computer-chats/:machineId?/:chatId?" element={<ComputerChatsPage />} />
                <Route path="/diagrams" element={<DiagramsHubPage />} />
                <Route path="/wireframes" element={<WireframesHubPage />} />
                <Route path="/organizations/:orgId/projects/:projectId/design/audit" element={<ProjectDesignAuditPage />} />
                <Route path="/designs" element={<DesignsHubPage />} />
                <Route path="/product" element={<ProductHubPage />} />
                <Route path="/documentation" element={<ProductHubPage documentation />} />
                <Route
                  path="/organizations/:orgId/projects/:projectId/documentation/:mapId?"
                  element={<ProjectDocumentationPage />}
                />
                <Route path="/workflows" element={<WorkflowsHubPage />} />
                <Route path="/skill-library/:entryId?" element={
                  <SkillLibraryPage Detail={EntryDetails} Agents={AgentAccess} Refresh={RefreshControl} />
                } />
                <Route
                  path="/organizations/:orgId/projects/:projectId/workflows"
                  element={
                    <Suspense fallback={<p className="status-message">Loading workflows...</p>}>
                      <ProjectWorkflowsPage />
                    </Suspense>
                  }
                />
                <Route path="/videos" element={<VideosHubPage />} />
                <Route path="/names" element={<NamesHubPage />} />
                <Route path="/seo" element={<SeoHubPage />} />
                <Route path="/names/:sessionId" element={<NameSessionPage />} />
                <Route path="/organizations" element={<OrganizationsPage />} />
                <Route path="/devices" element={<DevicesPage />} />
                <Route
                  path="/browsers"
                  element={<Navigate to="/devices" replace />}
                />
                <Route
                  path="/connected-machines"
                  element={<Navigate to="/devices" replace />}
                />
                <Route path="/download" element={<DownloadPage />} />
                <Route
                  path="/download/extension-lab"
                  element={<ExtensionLabPage />}
                />
                <Route path="/settings/agent-models" element={<AgentModelsSettingsPage />} />
                <Route element={<AdminRoute />}>
                  <Route path="/analytics" element={<AnalyticsPage />} />
                  <Route path="/metrics" element={<MetricsPage />} />
                  <Route path="/cloud" element={<CloudPage />} />
                  <Route path="/logs" element={<LogsPage />} />
                  <Route path="/admin/users" element={<AdminUsersPage />} />
                  <Route
                    path="/admin/devices"
                    element={<Navigate to="/devices" replace />}
                  />
                  <Route
                    path="/settings/chatbot"
                    element={<ChatbotSettingsPage />}
                  />
                  <Route
                    path="/settings/chatbot/testing"
                    element={<ChatbotTestingPage />}
                  />
                  <Route
                    path="/settings/mcp-tools"
                    element={<McpToolsSettingsPage />}
                  />
                  <Route
                    path="/settings/storage"
                    element={<StorageSettingsPage />}
                  />
                  <Route
                    path="/settings/seo"
                    element={<SeoSettingsPage />}
                  />
                </Route>
                <Route
                  path="/organizations/:orgId"
                  element={<OrganizationProjectsPage />}
                />
                <Route
                  path="/organizations/:orgId/activity"
                  element={<OrganizationActivityPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId"
                  element={<ProjectTasksPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/qa-info"
                  element={<ProjectQaInfoPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/diagrams"
                  element={<ProjectDiagramsPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/wireframes"
                  element={<ProjectWireframesPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/videos"
                  element={<ProjectVideosPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/names"
                  element={<Navigate to="/names" replace />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/names/:sessionId"
                  element={<LegacyNameSessionRedirect />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/product"
                  element={<ProductHubPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/product/:mapId"
                  element={<ProjectProductPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/seo"
                  element={<ProjectSeoPage />}
                />
                <Route
                  path="/organizations/:orgId/projects/:projectId/seo/:siteId"
                  element={<SeoSitePage />}
                />
                <Route path="/" element={<Navigate to="/board" replace />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/board" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
