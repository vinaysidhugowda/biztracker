/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#4361ee',
          light: '#4cc9f0',
          dark: '#3f37c9'
        },
        secondary: '#f72585',
        accent: '#4cc9f0',
        success: '#4ade80',
        warning: '#facc15',
        danger: '#f87171',
        light: '#f8fafc',
        // Named "ink" (not "dark") so it can't collide with the `dark:`
        // variant prefix used throughout the app for dark-mode styling.
        ink: '#1e293b',
        'light-gray': '#e2e8f0'
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Tahoma', 'Geneva', 'Verdana', 'sans-serif']
      },
      borderRadius: {
        'card': '16px',
        'daily': '14px'
      },
      boxShadow: {
        'card': '0 10px 30px rgba(0, 0, 0, 0.08)',
        'daily': '0 10px 30px rgba(15,30,50,0.08)'
      },
      transitionDuration: {
        '400': '400ms'
      }
    }
  },
  plugins: [
    require('@tailwindcss/forms')
  ]
}

