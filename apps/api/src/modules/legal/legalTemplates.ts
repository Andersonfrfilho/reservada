// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { SiteLocale } from '@/shared/i18n/siteLocales';

import { LEGAL_PAGE_KIND, type LegalPageKind } from './legal.constant';
import type { LegalTemplateSet } from './legal.types';
import { LEGAL_TEMPLATES_EN } from './legalTemplates.en';
import { LEGAL_TEMPLATES_ES } from './legalTemplates.es';
import { LEGAL_TEMPLATES_ZH } from './legalTemplates.zh';

// Generic texts, valid for any company: everything that is the company's own arrives through {{placeholders}} at serving time.
const PRIVACY_TEMPLATE = `Esta política explica, em linguagem simples, como {{displayName}} cuida dos seus dados pessoais quando você usa este site, faz uma reserva ou conversa conosco pelo WhatsApp, em conformidade com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).

## 1. Quem é o responsável pelos seus dados

{{controllerIdentity}}

Fale com a gente sobre qualquer assunto desta política {{contactSentence}}.

## 2. Quais dados coletamos

- **Pedidos de reserva e de orçamento pelo site:** nome, telefone, e-mail, CPF, datas, número de pessoas, observações e, quando a reserva é em nome de uma empresa, os dados de faturamento (CNPJ, razão social e endereço) e dos acompanhantes que você informar.
- **Quem vem e o que a acomodação precisa:** quantos adultos e crianças, a idade de cada criança (para bebês, em meses) e se precisa de berço, para preparar a hospedagem.
- **Surpresa de boas-vindas e ofertas (tudo opcional):** gênero, data de nascimento (sua e dos acompanhantes), ocasião especial (aniversário, lua de mel, comemoração), a data dela e algo que você ama, como um vinho ou um chocolate. Usamos esses dados para **preparar surpresas** de boas-vindas, para conferir a idade mínima de alguns itens e, **somente se você marcar a caixa separada "Quero receber ofertas personalizadas"**, para mostrar a você sugestões e ofertas que combinam com o seu perfil (por exemplo, um opcional ou um cupom). Só a equipe vê esses dados, e eles não aparecem em relatórios exportados nem em registros de funcionamento do sistema. A equipe pode usar a data de aniversário para lembrar da data e sugerir um mimo (por exemplo, pelo signo); você não vê essa sugestão. Se você não informar, nada muda na sua reserva.
- **Conta na área do hóspede:** nome, telefone, e-mail e CPF. O CPF não é guardado de forma legível: guardamos apenas uma impressão digital irreversível dele e os últimos dígitos, para você se identificar e para evitar contas duplicadas. A senha é guardada de forma protegida (nunca em texto aberto).
- **CPF e endereço de cobrança (opcional, com o seu consentimento):** para você não digitar de novo ao gerar um boleto, guardamos o seu CPF e o endereço de cobrança, cifrados campo a campo (nunca em texto legível, nunca em logs nem em mensagens de WhatsApp); a tela mostra o CPF só mascarado. A base legal é o seu consentimento (LGPD, art. 7º, I). Você pode alterar o endereço, ou apagar o CPF e o endereço, a qualquer momento em Minha conta > Perfil > Endereço e CPF de cobrança, e eles também são apagados quando você pede a exclusão da conta. Se quem paga o boleto for outra pessoa ou uma empresa, o CPF ou CNPJ e o endereço dela são usados só naquela cobrança e não são guardados. O CPF da sua própria conta, que você já informou no cadastro para identificar você, passa a ser guardado cifrado quando você o digita ao gerar um boleto, para não pedir de novo; o endereço só é guardado se você marcar a opção.
- **CPF para a nota fiscal (NFS-e):** para emitir a nota fiscal de serviço dos pagamentos, guardamos o seu CPF (nunca em logs nem em mensagens, e a tela o mostra só mascarado), separado do CPF opcional do boleto. A base legal é a obrigação legal (LGPD, art. 7º, II). O prazo de guarda é de 5 anos, conforme a obrigação fiscal; se houver nota emitida, o CPF permanece guardado pelo prazo mesmo que você peça a exclusão da conta (LGPD, art. 16, I), e é apagado se não houver nota.
- **Google Agenda (opcional, com o seu consentimento):** se você conectar a sua conta Google na área do hóspede, guardamos o e-mail dela (mostrado só mascarado) e um token de acesso, **cifrado**, que nunca aparece na tela nem em logs. Para cada reserva da sua conta enviamos ao seu Google Agenda apenas o nome do pacote, as datas e horários, o número de pessoas, o código da reserva, o link da reserva na sua conta e o endereço para chegar; **nunca** CPF, telefone, e-mail, valores, observações, data de nascimento ou acompanhantes. O aplicativo só acessa a agenda que ele mesmo cria na sua conta ("Reservas — nome da empresa"), nunca as suas outras agendas.
- **Conversas por WhatsApp:** o número de telefone, o nome de perfil, as mensagens trocadas com o nosso atendimento (robô e equipe) e os arquivos, fotos ou áudios que você enviar.
- **Cupons e campanhas:** nome, e-mail ou telefone que você informa para receber um cupom.
- **Dados técnicos:** endereço IP e registros de acesso, usados para segurança e para evitar abusos. Cookies de medição e publicidade só são ativados depois que você aceita no aviso de cookies.

Não pedimos dados sensíveis (saúde, religião, política etc.). Se você os escrever em uma mensagem ou em um campo de observações, eles serão tratados com o mesmo cuidado e apenas para atender o seu pedido.

## 3. Para que usamos e em qual base legal

Cada uso dos dados tem uma base legal da LGPD (art. 7º):

- **Receber, confirmar, alterar e cancelar reservas e pedidos:** execução de contrato ou de procedimentos preliminares a pedido seu (inciso V).
- **Preparar a acomodação (idade das crianças, berço):** execução de contrato ou de procedimentos preliminares a pedido seu (inciso V).
- **Preparar a surpresa de boas-vindas (gênero, data de nascimento, ocasião, o que você ama):** consentimento (inciso I), dado ao preencher esses campos opcionais, que você pode retirar a qualquer momento avisando a equipe.
- **Mostrar ofertas e sugestões personalizadas pelo seu perfil:** consentimento (inciso I), dado à parte, na caixa "Quero receber ofertas personalizadas" (desmarcada por padrão). Você pode revogar quando quiser, na sua área do hóspede (Perfil), e as sugestões deixam de aparecer; reservas já feitas não mudam.
- **Responder suas mensagens e prestar atendimento:** execução de contrato ou procedimentos preliminares (inciso V).
- **Criar e manter a sua conta na área do hóspede:** execução de contrato (inciso V).
- **Enviar e-mails e mensagens sobre a sua reserva (confirmação, lembrete, mudança de data):** execução de contrato (inciso V).
- **Mostrar as suas reservas na sua própria agenda Google:** consentimento (inciso I), dado ao clicar em "Conectar" no Perfil da área do hóspede. Você pode revogar a qualquer momento, em "Desconectar" no Perfil ou nas permissões da sua conta Google; ao desconectar, apagamos a agenda criada e os eventos.
- **Enviar cupons e novidades:** consentimento (inciso I), que você pode retirar a qualquer momento.
- **Medir o uso do site e anúncios (cookies de análise):** consentimento (inciso I), dado no aviso de cookies.
- **Guardar registros fiscais, contábeis e de reservas:** cumprimento de obrigação legal ou regulatória (inciso II).
- **Segurança, prevenção a fraudes e defesa em caso de disputa:** legítimo interesse (inciso IX) e exercício regular de direitos (inciso VI).

## 4. Com quem compartilhamos

Não vendemos seus dados. Eles são compartilhados apenas com quem precisa deles para o serviço funcionar, sempre sob contrato:

- **Meta (WhatsApp):** as conversas passam pela plataforma WhatsApp Business, da Meta, que atua como operadora do atendimento. O WhatsApp tem a própria política de privacidade.
- **Provedor de e-mail:** para enviar as mensagens sobre a sua reserva.
- **Provedor de hospedagem e banco de dados:** onde o sistema e os dados ficam armazenados.
- **Google (Agenda):** somente se você conectar a sua conta, para criar e manter na sua agenda os eventos das suas reservas.
- **Ferramentas de medição (Google, Meta Pixel):** somente se você aceitar os cookies de análise.
- **Autoridades:** quando a lei ou uma ordem judicial exigir.

Alguns desses fornecedores têm servidores fora do Brasil. Nesses casos, a transferência internacional segue a LGPD (art. 33), com contratos e garantias de proteção equivalentes.

## 5. Por quanto tempo guardamos

- **Reservas, pedidos e dados fiscais:** pelo prazo exigido pela legislação fiscal e contábil e, depois disso, apenas o necessário para a defesa em eventual disputa.
- **Conta na área do hóspede:** enquanto ela existir. Você pode pedir a exclusão a qualquer momento (veja [Exclusão de dados]({{deletionUrl}})).
- **Conversas de WhatsApp:** pelo tempo necessário para o atendimento e para comprovar o que foi combinado.
- **Cupons e campanhas:** até você retirar o consentimento ou a campanha terminar.
- **Ofertas personalizadas:** até você revogar o consentimento na área do hóspede ou pedir a exclusão da conta.
- **Google Agenda:** o token e a ligação existem até você desconectar ou pedir a exclusão da conta; nos dois casos o acesso é revogado e a agenda criada é apagada.
- **Registros de segurança (IP e acessos):** por períodos curtos e apenas para segurança.

Terminado o prazo, os dados são apagados ou anonimizados.

## 6. Seus direitos (LGPD, art. 18)

Você pode pedir, a qualquer momento e sem custo:

- confirmação de que tratamos seus dados e acesso a eles;
- correção de dados incompletos, inexatos ou desatualizados;
- anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;
- portabilidade dos dados a outro fornecedor, mediante requisição expressa;
- eliminação dos dados tratados com o seu consentimento;
- informação sobre com quem compartilhamos os dados;
- informação sobre a possibilidade de não consentir e sobre as consequências da negativa;
- revogação do consentimento e revisão de decisões tomadas apenas de forma automatizada.

**Como pedir:** {{contactSentence}}, ou, se você tem conta, pela [área do hóspede]({{accountUrl}}). Para pedir a exclusão dos seus dados, siga o passo a passo em [Exclusão de dados]({{deletionUrl}}). Respondemos em até {{deletionDays}} dias. Se não ficar satisfeito, você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).

## 7. Segurança

Usamos conexão criptografada (HTTPS), senhas protegidas, controle de acesso por perfil na equipe, registro de atividades e cópias de segurança. Nenhum sistema é totalmente imune, mas avisamos você e a ANPD caso ocorra um incidente que possa causar dano relevante.

## 8. Cookies

Usamos cookies essenciais para o site funcionar (por exemplo, para manter você conectado à sua conta). Cookies de análise e de publicidade só são ativados se você aceitar no aviso de cookies, e você pode mudar de ideia limpando os dados do site no navegador.

## 9. Crianças e adolescentes

O site é destinado a adultos. Dados de crianças e adolescentes (por exemplo, a idade de quem vai se hospedar) são tratados somente com o consentimento de um dos pais ou responsáveis, e apenas para organizar a estadia, no melhor interesse da criança.

## 10. Mudanças nesta política

Podemos atualizar esta política quando o serviço ou a lei mudarem. A data da última atualização aparece no topo da página; mudanças relevantes serão avisadas pelo site ou pelos nossos canais de atendimento.`;

const TERMS_TEMPLATE = `Estes termos explicam como usar o site e o atendimento por WhatsApp de {{displayName}}. Ao usá-los, você concorda com o que está escrito aqui. Se não concordar, por favor não use os serviços.

## 1. Quem somos

{{controllerIdentity}}

## 2. O que o site e o atendimento oferecem

O site apresenta a empresa e permite enviar pedidos de reserva, orçamento, reserva de mesa e pedidos antecipados. O atendimento por WhatsApp responde dúvidas e coleta os mesmos pedidos, com ajuda de um robô e, quando necessário, de uma pessoa da equipe.

## 3. Como funciona o pedido de reserva

- O pedido feito pelo site ou pelo WhatsApp é um **pedido de reserva**: ele só está garantido depois que a nossa equipe **confirma** por e-mail, WhatsApp ou na sua área do hóspede.
- Até a confirmação, a data pode ser negada ou ajustada, por exemplo se já estiver ocupada.
- Você é responsável pela veracidade dos dados informados (nome, telefone, CPF, número de pessoas e datas).

## 4. Preços e disponibilidade

Os preços e as condições exibidos no site e no WhatsApp são informativos e podem mudar sem aviso prévio. Vale o valor confirmado pela equipe no momento da confirmação da reserva. Fotos e descrições são ilustrativas e podem ter pequenas diferenças.

## 5. Cancelamento e mudança de data

O cancelamento, a mudança de data e eventuais reembolsos seguem as regras da empresa para o pacote ou serviço escolhido, informadas na confirmação da reserva e nas perguntas frequentes do atendimento. Quando permitido, você pode pedir a troca de data pela sua [área do hóspede]({{accountUrl}}) ou falando com a equipe {{contactSentence}}.

{{cancellationRules}}

Nada aqui afasta os direitos que o Código de Defesa do Consumidor lhe garante, inclusive o de arrependimento em compras feitas à distância, quando aplicável.

## 6. Sua conta

Para acessar a área do hóspede você usa seus dados de identificação. Mantenha a sua senha em segurança e avise a gente se suspeitar de uso indevido. Podemos bloquear temporariamente o acesso após várias tentativas erradas, para proteger você.

## 7. Uso adequado

Não é permitido usar o site ou o WhatsApp para fraudar reservas, enviar conteúdo ilegal, ofensivo ou malicioso, tentar acessar áreas restritas, sobrecarregar o sistema ou coletar dados de outras pessoas.

## 8. Dados pessoais

O tratamento dos seus dados está descrito na nossa [Política de Privacidade]({{privacyUrl}}). Para pedir a exclusão dos dados, veja [Exclusão de dados]({{deletionUrl}}).

## 9. Responsabilidade

Fazemos o possível para manter o site e o atendimento disponíveis e corretos, mas não garantimos funcionamento ininterrupto nem ausência total de erros. Não nos responsabilizamos por indisponibilidade de serviços de terceiros (como o WhatsApp, a internet ou o provedor de e-mail) nem por prejuízos causados por informações incorretas fornecidas por você, nos limites da lei.

## 10. Propriedade intelectual

Nome, marca, textos, fotos e demais conteúdos do site pertencem a {{displayName}} ou a quem os licenciou, e não podem ser copiados ou usados comercialmente sem autorização.

## 11. Mudanças nos termos

Podemos atualizar estes termos. A data da última atualização aparece no topo da página. Reservas já confirmadas seguem as condições vigentes na data da confirmação.

## 12. Lei aplicável e foro

Estes termos são regidos pelas leis do Brasil. Fica eleito o {{jurisdiction}} para resolver eventuais disputas, ressalvado o direito do consumidor de ajuizar a ação no foro do seu domicílio.

## 13. Contato

Dúvidas sobre estes termos: {{contactSentence}}.`;

const DELETION_TEMPLATE = `Você tem direito de pedir que {{displayName}} apague os seus dados pessoais (LGPD, art. 18, VI). Esta página explica como pedir e o que acontece depois.

## Como pedir a exclusão

**Opção 1 — pela sua conta no site (mais rápido)**

1. Entre na [área do hóspede]({{accountUrl}}) com o seu telefone e CPF (ou e-mail e senha).
2. Abra a aba **Perfil**.
3. Clique em **Excluir minha conta e meus dados** e confirme.

Isso envia o pedido para a nossa equipe e mostra uma confirmação na tela.

**Opção 2 — por mensagem**

Envie a solicitação {{contactSentence}}, escrevendo "Quero excluir meus dados" e informando o **nome completo** e o **telefone** usados nas reservas ou nas conversas. Se for pedir por e-mail, use o mesmo e-mail cadastrado. Podemos pedir uma confirmação simples de identidade, para ninguém apagar os dados de outra pessoa.

{{contactChannels}}

## O que acontece depois

1. Registramos o pedido e avisamos a equipe responsável.
2. Conferimos a sua identidade, se necessário.
3. Apagamos ou anonimizamos os seus dados em até **{{deletionDays}} dias** e avisamos você quando terminar, pelo mesmo canal do pedido.

## O que é apagado

- a sua conta na área do hóspede e o acesso a ela;
- o seu cadastro (nome, telefone, e-mail e identificação por CPF);
- as conversas de WhatsApp e os arquivos que você enviou;
- a conexão com o seu Google Agenda (acesso revogado e agenda criada apagada);
- contatos de campanhas e cupons;
- os dados pessoais de acompanhantes cadastrados.

## O que podemos precisar guardar

A lei nos obriga a manter alguns registros mesmo depois do seu pedido, e só pelo tempo exigido:

- dados de reservas e pedidos concluídos que sustentam documentos fiscais e contábeis;
- registros necessários para a defesa em processos judiciais, administrativos ou arbitrais;
- registros de segurança e de auditoria (por exemplo, o próprio histórico do seu pedido de exclusão).

Esses dados ficam bloqueados para qualquer outro uso e são apagados quando o prazo legal termina. Reservas futuras ainda não concluídas podem ser canceladas por você antes da exclusão; se ficarem pendentes, falaremos com você.

## Dúvidas

Fale com a gente {{contactSentence}}. Mais detalhes sobre como tratamos os dados estão na [Política de Privacidade]({{privacyUrl}}).`;

const TEMPLATES: Readonly<Record<SiteLocale, LegalTemplateSet>> = {
  'pt-BR': { [LEGAL_PAGE_KIND.PRIVACY]: PRIVACY_TEMPLATE, [LEGAL_PAGE_KIND.TERMS]: TERMS_TEMPLATE, [LEGAL_PAGE_KIND.DELETION]: DELETION_TEMPLATE },
  en: LEGAL_TEMPLATES_EN,
  es: LEGAL_TEMPLATES_ES,
  'zh-CN': LEGAL_TEMPLATES_ZH,
};

// The two privacy bullets about the welcome surprise (what is collected, and why), in every locale; they go away when the company does not ask for it.
const WELCOME_SURPRISE_BULLET_PREFIXES = [
  '- **Surpresa de boas-vindas', '- **Preparar a surpresa', '- **Welcome surprise', '- **Preparing the welcome surprise',
  '- **Sorpresa de bienvenida', '- **Preparar la sorpresa', '- **欢迎惊喜与优惠', '- **准备欢迎惊喜',
] as const;

export function legalTemplateOf(kind: LegalPageKind, locale: SiteLocale = 'pt-BR', options: { readonly isWelcomeSurpriseEnabled?: boolean } = {}): string {
  const template = TEMPLATES[locale][kind];
  if (options.isWelcomeSurpriseEnabled !== false) return template;
  return template.split('\n').filter((line) => !WELCOME_SURPRISE_BULLET_PREFIXES.some((prefix) => line.startsWith(prefix))).join('\n');
}
