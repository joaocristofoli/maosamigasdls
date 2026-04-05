<div style="font-family: Arial, Helvetica, sans-serif; background: #f4f7f6; color: #1f2937; padding: 32px;">
  <table style="width: 100%; border-collapse: separate; border-spacing: 0; background: #0f766e; color: #ffffff; border-radius: 22px; overflow: hidden;">
    <tr>
      <td style="padding: 28px 32px; vertical-align: top;">
        <div style="font-size: 12px; letter-spacing: 2px; text-transform: uppercase; opacity: 0.82;">Maos Amigas Cuidadores</div>
        <div style="font-size: 34px; line-height: 1.08; font-weight: 800; margin-top: 12px;">{{titulo_proposta}}</div>
        <div style="font-size: 15px; line-height: 1.55; margin-top: 12px; opacity: 0.92;">
          Proposta personalizada para atendimento domiciliar, com foco em seguranca, previsibilidade e conforto para a familia.
        </div>
      </td>
      <td style="width: 230px; padding: 28px 32px; text-align: right; vertical-align: top;">
        <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1.5px; opacity: 0.78;">Data de emissao</div>
        <div style="font-size: 19px; font-weight: 700; margin-top: 8px;">{{data_proposta}}</div>
        <div style="margin-top: 18px; display: inline-block; background: #ecfeff; color: #0f766e; padding: 8px 14px; border-radius: 999px; font-size: 12px; font-weight: 700;">
          {{status_proposta}}
        </div>
      </td>
    </tr>
  </table>

  <div style="height: 18px;"></div>

  <table style="width: 100%; border-collapse: separate; border-spacing: 0;">
    <tr>
      <td style="width: 64%; vertical-align: top; padding-right: 16px;">
        <div style="background: #ffffff; border: 1px solid #dbe5e2; border-radius: 18px; padding: 24px;">
          <div style="font-size: 18px; font-weight: 800; color: #0f766e; margin-bottom: 14px;">Dados do paciente</div>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.55;">
            <tr><td style="padding: 10px 0; color: #6b7280; width: 34%;">Nome</td><td style="padding: 10px 0; font-weight: 700;">{{nome_paciente}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">CPF</td><td style="padding: 10px 0;">{{cpf_paciente}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Contato principal</td><td style="padding: 10px 0;">{{nome_contato_principal}} - {{telefone_contato_principal}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Email do caso</td><td style="padding: 10px 0;">{{email_contato_principal}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Responsavel principal</td><td style="padding: 10px 0;">{{nome_responsavel_principal}} - {{telefone_responsavel_principal}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Endereco</td><td style="padding: 10px 0;">{{endereco_paciente}}, {{bairro_paciente}} - {{cidade_paciente}}/{{estado_paciente}}</td></tr>
          </table>
        </div>

        <div style="height: 16px;"></div>

        <div style="background: #ffffff; border: 1px solid #dbe5e2; border-radius: 18px; padding: 24px;">
          <div style="font-size: 18px; font-weight: 800; color: #0f766e; margin-bottom: 14px;">Escopo do atendimento</div>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.55;">
            <tr><td style="padding: 10px 0; color: #6b7280; width: 34%;">Profissional indicado</td><td style="padding: 10px 0; font-weight: 700;">{{tipo_profissional}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Tipo de cuidado</td><td style="padding: 10px 0;">{{tipo_cuidado}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Turno</td><td style="padding: 10px 0;">{{turno_atendimento}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Agenda</td><td style="padding: 10px 0; white-space: pre-line;">{{agenda_dias}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Inicio previsto</td><td style="padding: 10px 0;">{{data_inicio}}</td></tr>
            <tr><td style="padding: 10px 0; color: #6b7280;">Periodo</td><td style="padding: 10px 0;">{{periodo_contrato}}</td></tr>
          </table>

          <div style="margin-top: 18px; padding: 16px 18px; background: #f7fbfa; border: 1px solid #dbe5e2; border-radius: 14px;">
            <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; color: #0f766e; font-weight: 700; margin-bottom: 8px;">Resumo clinico</div>
            <div style="font-size: 14px; line-height: 1.7;">
              <strong>Quadro clinico:</strong> {{quadro_clinico}}<br />
              <strong>Diagnosticos:</strong> {{diagnosticos}}<br />
              <strong>Nivel de risco:</strong> {{nivel_risco}}<br />
              <strong>Observacoes operacionais:</strong> {{necessidades_especiais}}
            </div>
          </div>

          <div style="margin-top: 18px; padding: 16px 18px; background: #fdfefe; border-left: 4px solid #14b8a6; border-radius: 12px;">
            <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; color: #0f766e; font-weight: 700; margin-bottom: 8px;">Descricao da proposta</div>
            <div style="font-size: 14px; line-height: 1.7; white-space: pre-line;">{{descricao_proposta}}</div>
          </div>
        </div>
      </td>

      <td style="width: 36%; vertical-align: top;">
        <div style="background: #ffffff; border: 1px solid #dbe5e2; border-radius: 18px; padding: 24px;">
          <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; color: #6b7280;">Investimento mensal</div>
          <div style="font-size: 40px; line-height: 1.08; font-weight: 800; color: #0f766e; margin-top: 10px;">{{valor}}</div>
          <div style="font-size: 14px; color: #6b7280; margin-top: 8px;">Valor principal previsto para esta contratacao.</div>

          <div style="margin-top: 18px; border-top: 1px solid #e5eeeb; padding-top: 18px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.6;">
              <tr><td style="padding: 7px 0; color: #6b7280;">Forma de pagamento</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{metodo_pagamento}}</td></tr>
              <tr><td style="padding: 7px 0; color: #6b7280;">Periodo de pagamento</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{periodo_pagamento}}</td></tr>
              <tr><td style="padding: 7px 0; color: #6b7280;">Tipo de contrato</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{tipo_contrato}}</td></tr>
              <tr><td style="padding: 7px 0; color: #6b7280;">Desconto</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{desconto_percentual}}</td></tr>
              <tr><td style="padding: 7px 0; color: #6b7280;">Valor do desconto</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{desconto_valor}}</td></tr>
            </table>
          </div>

          {{#se tipo_cuidado == "PLANTAO"}}
          <div style="margin-top: 18px; padding: 16px 18px; background: #f7fbfa; border: 1px solid #dbe5e2; border-radius: 14px;">
            <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; color: #0f766e; font-weight: 700; margin-bottom: 8px;">Detalhamento de plantao</div>
            <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.6;">
              <tr><td style="padding: 7px 0; color: #6b7280;">Valor por plantao</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{valor_plantao}}</td></tr>
              <tr><td style="padding: 7px 0; color: #6b7280;">Plantoes no mes</td><td style="padding: 7px 0; text-align: right; font-weight: 700;">{{plantoes_mes}}</td></tr>
            </table>
          </div>
          {{/se}}

          {{#se tipo_cuidado == "SERVICO"}}
          <div style="margin-top: 18px; padding: 16px 18px; background: #f7fbfa; border: 1px solid #dbe5e2; border-radius: 14px;">
            <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; color: #0f766e; font-weight: 700; margin-bottom: 8px;">Servicos inclusos</div>
            <div style="font-size: 14px; line-height: 1.7; white-space: pre-line;">{{servicos_contratados}}</div>
          </div>
          {{/se}}

          <div style="margin-top: 18px; padding: 16px 18px; background: #0f766e; color: #ffffff; border-radius: 14px;">
            <div style="font-size: 13px; text-transform: uppercase; letter-spacing: 1.3px; opacity: 0.82;">Proximo passo</div>
            <div style="font-size: 16px; line-height: 1.6; font-weight: 700; margin-top: 8px;">
              Com a aprovacao desta proposta, seguimos para formalizacao contratual e programacao operacional do atendimento.
            </div>
          </div>
        </div>
      </td>
    </tr>
  </table>

  <div style="height: 16px;"></div>

  <div style="background: #ffffff; border: 1px solid #dbe5e2; border-radius: 18px; padding: 24px;">
    <div style="font-size: 18px; font-weight: 800; color: #0f766e; margin-bottom: 14px;">Observacoes importantes</div>
    <div style="font-size: 14px; line-height: 1.75; color: #374151;">
      - Esta proposta considera as informacoes operacionais e clinicas disponiveis ate a data de emissao.<br />
      - Ajustes de escopo, frequencia ou agenda podem alterar o valor final contratado.<br />
      - O atendimento sera iniciado conforme disponibilidade operacional e confirmacao formal da familia.<br />
      - Em caso de necessidade, a equipe podera recomendar adequacoes no perfil profissional ou no formato do cuidado.
    </div>
  </div>

  <div style="height: 16px;"></div>

  <div style="background: #ffffff; border: 1px solid #dbe5e2; border-radius: 18px; padding: 24px;">
    <div style="font-size: 18px; font-weight: 800; color: #0f766e; margin-bottom: 14px;">Aceite</div>
    <div style="font-size: 14px; line-height: 1.75; color: #374151;">
      Caso esta proposta esteja alinhada com a necessidade da familia, seguimos para a etapa contratual com os dados acima.
    </div>

    <table style="width: 100%; border-collapse: collapse; margin-top: 34px; font-size: 14px;">
      <tr>
        <td style="width: 56%; padding-right: 24px; vertical-align: bottom;"><div style="border-top: 1px solid #94a3b8; padding-top: 10px; color: #6b7280;">Assinatura do contratante</div></td>
        <td style="width: 20%; padding-right: 12px; vertical-align: bottom;"><div style="border-top: 1px solid #94a3b8; padding-top: 10px; color: #6b7280;">Data</div></td>
        <td style="width: 24%; vertical-align: bottom;"><div style="border-top: 1px solid #94a3b8; padding-top: 10px; color: #6b7280;">Documento</div></td>
      </tr>
    </table>
  </div>
</div>\nEOF\nls -lh ~/cuidarsenior/docs/proposta-paciente-v3.md\n","yield_time_ms":1000,"max_output_tokens":3000} to=functions.write_stdin  qq彩票?
