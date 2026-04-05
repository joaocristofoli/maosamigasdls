import { NextRequest, NextResponse } from 'next/server'
import { canonicalizeCityLabel } from '@/lib/city-utils'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const rawCep = searchParams.get('cep') || ''
  const sanitizedCep = rawCep.replace(/\\D/g, '')

  if (sanitizedCep.length !== 8) {
    return NextResponse.json({ error: 'CEP invalido' }, { status: 400 })
  }

  try {
    // eslint-disable-next-line
    const response = await fetch(`https://viacep.com.br/ws/${sanitizedCep}/json/`)
    if (!response.ok) {
      return NextResponse.json({ error: 'Erro ao consultar CEP' }, { status: response.status })
    }

    const data = await response.json()
    if (data.erro || !data.localidade || !data.uf) {
      return NextResponse.json({ error: 'CEP nao encontrado' }, { status: 404 })
    }

    // Checking if uf maps to a standard Brazilian state length natively just in case
    if (String(data.uf).length !== 2) {
      return NextResponse.json({ error: 'CEP nao encontrado' }, { status: 404 })
    }

    const cityOption = canonicalizeCityLabel(data.localidade) || canonicalizeCityLabel(`${data.localidade} - ${data.uf}`)
    const cityLabelOption = cityOption?.label || `${data.localidade} - ${data.uf}`

    return NextResponse.json({
      zipCode: `${sanitizedCep.slice(0, 5)}-${sanitizedCep.slice(5)}`,
      address: data.logradouro || '',
      neighborhood: data.bairro || '',
      cityLabel: cityLabelOption,
      cityName: cityOption?.cityName || data.localidade,
      stateCode: cityOption?.stateCode || data.uf,
      complement: data.complemento || '',
    })
  } catch (error) {
    console.error('Erro ao consultar CEP:', error)
    return NextResponse.json({ error: 'Erro ao consultar CEP' }, { status: 500 })
  }
}
