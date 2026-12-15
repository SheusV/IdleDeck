# IdleDeck

**Seus jogos idle de navegador em uma única janela no Windows.**

O IdleDeck permite abrir vários jogos, manter perfis separados e alternar entre contas sem recarregar a página a cada troca. Cada perfil guarda a própria sessão no computador.

**Versão de teste 0.2.6-beta.1** · Windows 10 e 11 de 64 bits · Interface em português

Para testar esta versão, use **Code → Download ZIP** na branch de testes, extraia a pasta e execute **Iniciar.cmd**. Para criar o executável portátil em Windows, execute `./portable.ps1` no PowerShell a partir da raiz do projeto. O ZIP será gerado em `dist`.

**[⬇ Versão anterior 0.2.5 Beta 1 para Windows x64 (ZIP portátil, 163 MB)](https://github.com/SheusV/IdleDeck/releases/download/v0.2.5-beta.1/IdleDeck-0.2.5-beta.1-win-x64.zip)**

[Notas da versão](https://github.com/SheusV/IdleDeck/releases/tag/v0.2.5-beta.1) · [Verificação SHA-256](https://github.com/SheusV/IdleDeck/releases/download/v0.2.5-beta.1/IdleDeck-0.2.5-beta.1-win-x64.zip.sha256)

![IdleDeck com o Tibia Legends Idle aberto, a lista de perfis à esquerda e os indicadores de desempenho no topo](assets/idledeck.png)

## Baixar e executar a versão publicada

1. Abra [Releases](https://github.com/SheusV/IdleDeck/releases) e escolha a versão desejada.
2. Em **Assets**, baixe o arquivo que termina em **win-x64.zip**.
3. Clique com o botão direito no ZIP, escolha **Extrair Tudo** e abra **IdleDeck.exe** dentro da pasta extraída.

O pacote Windows já inclui o Electron. Mantenha as DLLs e subpastas junto ao executável. Para criar um atalho, clique com o botão direito sobre o executável. As preferências continuam salvas no seu perfil do Windows.

O executável desta beta ainda não tem assinatura digital. O Windows pode exibir um aviso do SmartScreen. Confira a origem do download e compare o resultado do comando abaixo com o arquivo SHA-256 da versão. Se o valor for diferente, não execute o arquivo.

```powershell
Get-FileHash .\IdleDeck-0.2.5-beta.1-win-x64.zip -Algorithm SHA256
```

## Alternativa pelo código-fonte

1. No GitHub, clique em **Code → Download ZIP**.
2. Clique com o botão direito no arquivo baixado e selecione **Extrair Tudo**. Escolha uma pasta onde você tenha permissão de escrita.
3. Entre na pasta que contém este README e execute **Iniciar.cmd**.
4. Aguarde o primeiro download. Quando a janela abrir, selecione um jogo e clique em **Abrir**.

O primeiro uso requer internet e Windows PowerShell 5.1. O inicializador baixa o [Electron 44.12.2 para Windows x64](https://github.com/electron/electron/releases/tag/v44.12.2), compara o SHA-256 do arquivo com a lista publicada na mesma versão e extrai o conteúdo em `runtime`. Você pode executar o programa sem instalar Node.js, npm ou Git.

O terminal fecha após iniciar o aplicativo. Nas próximas vezes, use o atalho **IdleDeck** criado na pasta. Se o atalho não aparecer, continue usando **Iniciar.cmd**.

## Abrir um jogo

Há atalhos para [Tibia Legends Idle](https://play.tibialegends.net/), [Lux Idle](https://luxidle.com.br/jogar) e [Baiak Idle](https://baiakidle.com/). Para incluir outro jogo, escolha **Adicionar jogo**, informe um nome, o endereço HTTPS da página de entrada e um apelido para o perfil.

Confira o domínio exibido no topo antes de entrar. Use o formulário do próprio jogo. Para manter outra sessão do mesmo site, escolha **Nova conta** na barra lateral. Respeite as regras de cada servidor sobre contas simultâneas.

| Ação | Resultado |
| --- | --- |
| Clicar em um perfil | Abre a página ou traz a sessão existente para frente |
| Clicar em **•••** | Permite editar o nome ou excluir o item com confirmação |
| Clicar no **×** de um perfil | Encerra aquela página e conserva os dados locais |
| Clicar no **×** da janela | Mantém o programa na bandeja do Windows |
| Selecionar **Sair** | Encerra o aplicativo e todas as páginas |

## Configurações e desempenho

- **Keep Alive** vem ativado. Reduz as restrições de execução em segundo plano. O jogo pode impor pausas ou encerrar a sessão.
- **Restaurar sessões** reabre os perfis que estavam abertos ao sair. A validade da autenticação depende de cada site.
- **Evitar suspensão** solicita que o Windows continue ativo enquanto houver perfis abertos. Pode aumentar o consumo de bateria. O computador pode apagar a tela normalmente.
- **Modo econômico** é experimental e vem desativado. Ao minimizar ou recolher à bandeja, reduz a área de cada jogo para até 640 × 360, mantendo a proporção. O tamanho original volta ao restaurar. Alguns jogos podem mudar o layout ou pausar. Confira o progresso antes de usar por longos períodos.

O indicador no topo soma a CPU e a memória privada dos processos do aplicativo. Passe o mouse sobre o indicador para ver como a CPU se divide entre jogos, painel, processo gráfico e demais processos. A parcela gráfica mede CPU usada pelo processo gráfico. A atualização do painel pausa quando a janela está minimizada ou na bandeja.

Para comparar o modo econômico, use a mesma conta, a mesma área do jogo e o mesmo tempo de teste. Observe o grupo de processos do Electron no Gerenciador de Tarefas do Windows enquanto a janela estiver recolhida. Compare o progresso dentro do jogo nas duas condições.

## Dados locais

O IdleDeck funciona sem cadastro próprio. A lista de jogos, os apelidos e as preferências ficam em `%APPDATA%\idledeck`. O Chromium mantém cookies e armazenamento de cada perfil em partições separadas. Os jogos acessam seus respectivos servidores.

Mantenha a pasta de dados privada. Para relatar um problema, informe a versão, o Windows e os passos para reproduzir o erro. Oculte dados pessoais em capturas de tela.

Excluir um perfil limpa os dados locais de navegação correspondentes. Excluir um jogo afeta todos os perfis dele. Essas ações não excluem a conta no servidor. A cópia de segurança das preferências pode conter nomes e endereços anteriores.

## Problemas comuns

| Situação | Como resolver |
| --- | --- |
| O inicializador informa que faltam arquivos | Extraia o ZIP inteiro antes de executar |
| O download falha | Verifique o acesso ao GitHub e a permissão de escrita da pasta |
| O botão de entrada abre outro domínio | Cadastre o endereço HTTPS direto da página de jogo em um novo item |
| A autenticação exige uma janela externa | Janelas adicionais e mudanças de origem são bloqueadas. Use o acesso direto se o site oferecer essa opção |
| O atalho parou de funcionar após mover a pasta | Exclua apenas o atalho antigo e execute **Iniciar.cmd** novamente |
| A janela sumiu | Clique no ícone do IdleDeck na bandeja, inclusive na área de ícones ocultos |

## Atualizar

Selecione **Sair**, extraia a nova versão em outra pasta e abra **IdleDeck.exe** no pacote portátil ou **Iniciar.cmd** no código-fonte. As preferências e os perfis permanecem no diretório de dados do Windows.

## Desenvolvimento

O projeto usa Electron, JavaScript, HTML e CSS. Para executar os testes locais, use Node.js 24 na raiz do projeto.

```sh
node --test tests/*.test.js
```

Os testes cobrem a configuração, o isolamento lógico dos perfis, a navegação permitida, o painel e a gestão de energia. Os testes de interface simulam o ambiente gráfico. A compatibilidade depende de cada jogo.

O IdleDeck é independente dos jogos listados. As marcas pertencem aos respectivos titulares.

## Monitor de desempenho da v0.2.6

Para uma conta visível, experimente **Configurações → Jogo em 960 × 540**. O jogo fica centralizado e a área de desenho diminui em janelas grandes. Essa opção preserva a proporção da área disponível, sem ampliar janelas pequenas. O espaço adicional fica escuro. Desative se o jogo ocultar controles. O efeito sobre a CPU depende de como cada site desenha a cena. A comparação de dois minutos avalia apenas os modos na bandeja.

Abaixo de cada conta aberta, a barra lateral mostra CPU e memória privada do processo principal da página. Se o processo atender a mais de um perfil, o painel indica o compartilhamento. A soma das contas pode ser menor que o total, que inclui também processos auxiliares, a interface e a parte gráfica.

Abra **Desempenho**, selecione o aplicativo ou uma conta e escolha **15 min**, **1 h** ou **24 h**. A média e o pico usam as leituras disponíveis nesse intervalo. O gráfico mostra até 60 amostras recentes de CPU em ordem cronológica, sem representar o tempo entre elas. Passe o mouse sobre ele para conferir a escala.

O histórico fica em memória durante a execução, limitado a 2.880 amostras. O painel atualiza a cada 3 segundos e guarda uma amostra a cada 30 segundos enquanto houver sessões abertas. Para continuar a coleta com a janela minimizada, ative **Medir na bandeja**. A comparação de dois minutos tem coleta separada.

**Exportar histórico CSV** salva os intervalos relativos, o modo da janela, a CPU e a memória do aplicativo e dos perfis com processo individual. Os perfis recebem números no arquivo, sem nomes, URLs ou identificadores internos.

Em **Configurações**, a opção experimental **Reduzir outras contas** limita a área de desenho dos jogos atrás do perfil selecionado a até 640 × 360 quando o aplicativo está visível. A opção começa desligada. Confira o progresso nos jogos antes de usar por períodos longos.

## Diagnóstico opcional

Com o jogo aberto, use **Configurações → Comparar CPU e RAM**. A janela fica na bandeja por aproximadamente dois minutos. O primeiro minuto usa a área normal e o segundo usa a área reduzida. Os primeiros nove segundos de cada etapa são descartados. A comparação mede os processos do aplicativo e não verifica a conexão nem o progresso do personagem. O resumo mais recente fica em `%APPDATA%\idledeck\ultima-comparacao.txt`. Consulte-o em **Desempenho → Última comparação**. Restaurar a janela antes do fim cancela o teste.

