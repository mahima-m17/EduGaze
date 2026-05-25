import { createTheme, type MantineColorsTuple } from '@mantine/core';

const myColor: MantineColorsTuple = [
  '#eef3ff',
  '#dce4f5',
  '#b9c7e2',
  '#94a8d0',
  '#748dc1',
  '#5f7cb8',
  '#5474b4',
  '#44639f',
  '#39588f',
  '#2d4b81'
];

export const theme = createTheme({
  primaryColor: 'blue',
  primaryShade: 6,
  colors: {
    myColor,
  },
  fontFamily: 'Inter, system-ui, sans-serif',
  headings: {
    fontFamily: 'Outfit, Inter, system-ui, sans-serif',
    fontWeight: '700',
  },
  components: {
    Card: {
      defaultProps: {
        radius: 'md',
      },
      styles: () => ({
        root: {
          backgroundColor: 'var(--wg-bg-card)',
          border: '1px solid var(--wg-border)',
        },
      }),
    },
    Button: {
      defaultProps: {
        radius: 'md',
      }
    },
    Paper: {
      styles: () => ({
        root: {
          backgroundColor: 'var(--wg-bg-card)',
        },
      }),
    },
    TextInput: {
      styles: () => ({
        input: {
          backgroundColor: 'var(--wg-bg-input)',
          borderColor: 'var(--wg-border)',
        },
      }),
    },
    PasswordInput: {
      styles: () => ({
        input: {
          backgroundColor: 'var(--wg-bg-input)',
          borderColor: 'var(--wg-border)',
        },
      }),
    },
    NumberInput: {
      styles: () => ({
        input: {
          backgroundColor: 'var(--wg-bg-input)',
          borderColor: 'var(--wg-border)',
        },
      }),
    },
    Select: {
      styles: () => ({
        input: {
          backgroundColor: 'var(--wg-bg-input)',
          borderColor: 'var(--wg-border)',
        },
        dropdown: {
          backgroundColor: 'var(--wg-bg-card)',
          borderColor: 'var(--wg-border)',
        },
      }),
    },
  }
});
