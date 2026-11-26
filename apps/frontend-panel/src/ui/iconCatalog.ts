// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export type IconChoice = { readonly name: string; readonly label: string };

// Names are the site sprite ids (without "i-"); the stored value stays the bare name.
export const ICON_CHOICES: readonly IconChoice[] = [
  { name: 'bed', label: 'Cama' }, { name: 'utensils', label: 'Restaurante' }, { name: 'coffee', label: 'Café' },
  { name: 'sun', label: 'Sol' }, { name: 'moon', label: 'Lua' }, { name: 'flame', label: 'Fogo' },
  { name: 'leaf', label: 'Folha' }, { name: 'trees', label: 'Árvores' }, { name: 'mountain', label: 'Montanha' },
  { name: 'tent', label: 'Barraca' }, { name: 'compass', label: 'Bússola' }, { name: 'map-pin', label: 'Local' },
  { name: 'party', label: 'Festa' }, { name: 'music', label: 'Música' }, { name: 'gamepad', label: 'Jogos' },
  { name: 'sparkles', label: 'Brilho' }, { name: 'star', label: 'Estrela' }, { name: 'heart', label: 'Coração' },
  { name: 'handshake', label: 'Parceria' }, { name: 'accessibility', label: 'Acessibilidade' }, { name: 'paw', label: 'Pets' },
  { name: 'baby', label: 'Crianças' }, { name: 'users', label: 'Grupo' }, { name: 'user', label: 'Pessoa' },
  { name: 'wifi', label: 'Wi-Fi' }, { name: 'car', label: 'Estacionamento' }, { name: 'snowflake', label: 'Ar-condicionado' },
  { name: 'shower', label: 'Chuveiro' }, { name: 'bath', label: 'Banheira' }, { name: 'droplet', label: 'Água' },
  { name: 'fridge', label: 'Frigobar' }, { name: 'key', label: 'Chave' }, { name: 'home', label: 'Casa' },
  { name: 'camera', label: 'Foto' }, { name: 'shield', label: 'Segurança' }, { name: 'bell', label: 'Aviso' },
  { name: 'headset', label: 'Atendimento' }, { name: 'phone', label: 'Telefone' }, { name: 'mail', label: 'E-mail' },
  { name: 'clock', label: 'Horário' }, { name: 'calendar', label: 'Calendário' }, { name: 'briefcase', label: 'Trabalho' },
  { name: 'wallet', label: 'Carteira' }, { name: 'credit-card', label: 'Cartão' }, { name: 'receipt', label: 'Recibo' },
];
