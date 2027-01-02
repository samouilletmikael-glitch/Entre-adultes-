import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Capture silencieuse pour éviter tout écran blanc complet côté utilisateur.
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#090708] px-6 text-center text-[#F5ECE0]">
          <div className="max-w-md rounded-2xl border border-[#C9A461]/30 bg-[#120D10] p-8">
            <h1 className="font-display text-3xl font-semibold text-[#F5ECE0]">
              Entre adultes
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#C9BDAF]">
              L’affichage de la page a été interrompu de façon inattendue. Rechargez la page pour
              reprendre votre navigation.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="accent-cta-gradient mt-6 inline-flex min-h-[46px] items-center justify-center rounded-xl border border-[#E8D5B5]/22 px-6 py-3 text-sm font-semibold text-[#F5ECE0] cursor-pointer"
            >
              Recharger la page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
