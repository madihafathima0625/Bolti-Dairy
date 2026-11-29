import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

export class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-boundary-screen" lang="hi">
          <p className="error-boundary-message">
            कुछ गड़बड़ हो गई। आपका हिसाब सुरक्षित है। ऐप फिर से खोलें।
          </p>
          <button
            type="button"
            className="action-btn btn-primary"
            onClick={() => window.location.reload()}
          >
            ऐप फिर से खोलें
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </React.StrictMode>
  );
}
