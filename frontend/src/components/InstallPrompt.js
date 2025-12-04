import React, { useState, useEffect } from 'react';

const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    // Check if app is already installed (standalone mode)
    const isStandaloneMode = window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone ||
      document.referrer.includes('android-app://');
    
    setIsStandalone(isStandaloneMode);

    // Check if iOS
    const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    setIsIOS(iOS);

    // Check if already shown install prompt (localStorage)
    const installPromptShown = localStorage.getItem('installPromptShown');
    
    // Listen for beforeinstallprompt event (Android/Desktop)
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      
      // Show prompt if not already shown or if it's been more than 24 hours
      const lastShown = localStorage.getItem('installPromptLastShown');
      const now = Date.now();
      const oneDay = 24 * 60 * 60 * 1000;
      
      if (!installPromptShown || (lastShown && (now - parseInt(lastShown)) > oneDay)) {
        setShowInstallPrompt(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    // Check if app was just installed
    window.addEventListener('appinstalled', () => {
      console.log('PWA was installed');
      setDeferredPrompt(null);
      setShowInstallPrompt(false);
      localStorage.setItem('installPromptShown', 'true');
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      // For iOS, show instructions
      if (isIOS) {
        alert(
          'iOS ನಲ್ಲಿ install ಮಾಡಲು:\n\n' +
          '1. Safari browser ನಲ್ಲಿ Share button (↓) click ಮಾಡಿ\n' +
          '2. "Add to Home Screen" select ಮಾಡಿ\n' +
          '3. "Add" button click ಮಾಡಿ'
        );
        return;
      }
      return;
    }

    // Show the install prompt
    deferredPrompt.prompt();

    // Wait for the user to respond
    const { outcome } = await deferredPrompt.userChoice;

    if (outcome === 'accepted') {
      console.log('User accepted the install prompt');
      localStorage.setItem('installPromptShown', 'true');
      localStorage.setItem('installPromptLastShown', Date.now().toString());
    } else {
      console.log('User dismissed the install prompt');
    }

    setDeferredPrompt(null);
    setShowInstallPrompt(false);
  };

  const handleDismiss = () => {
    setShowInstallPrompt(false);
    localStorage.setItem('installPromptShown', 'true');
    localStorage.setItem('installPromptLastShown', Date.now().toString());
  };

  // Don't show if already installed or if prompt shouldn't be shown
  if (isStandalone || !showInstallPrompt) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-96 z-50 animate-slide-up">
      <div className="bg-white rounded-lg shadow-2xl border-2 border-blue-500 p-4 flex items-center gap-4">
        <div className="flex-shrink-0">
          <div className="w-12 h-12 bg-blue-500 rounded-lg flex items-center justify-center">
            <i className="fas fa-download text-white text-xl"></i>
          </div>
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-gray-800 text-sm mb-1">
            Install BizTracker App
          </h3>
          <p className="text-xs text-gray-600">
            {isIOS 
              ? 'Home screen ಗೆ add ಮಾಡಿ full screen experience ಪಡೆಯಿರಿ'
              : 'Install ಮಾಡಿ offline access ಮತ್ತು faster loading ಪಡೆಯಿರಿ'
            }
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleInstallClick}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors shadow-md"
          >
            Install
          </button>
          <button
            onClick={handleDismiss}
            className="px-3 py-2 text-gray-600 hover:text-gray-800 transition-colors"
            aria-label="Dismiss"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>
      </div>
    </div>
  );
};

export default InstallPrompt;

