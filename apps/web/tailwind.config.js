/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#222222',
        pencil: '#666666',
        stone: '#8a8a86',
        mist: '#c4c4bf',
        shade: '#ebebe8',
        paper: '#fafaf8',
      },
      fontFamily: {
        heading: ['Fraunces Variable', 'Fraunces', 'Georgia', 'serif'],
        sans: ['DM Sans Variable', 'DM Sans', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
