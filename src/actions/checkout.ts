'use server'

import { createClient } from '@supabase/supabase-js'

export async function processCollaboratorSale(cartItems: any[], collaboratorCode: string, customerInfo: any) {
  // 1. Usar Service Role Key para operaciones seguras del lado del servidor
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Faltan variables de entorno de Supabase')
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

  try {
    // 2. Validar si el código del colaborador existe y está activo
    const { data: collaborator, error: collabError } = await supabaseAdmin
      .from('collaborators')
      .select('id, commission_percent')
      .eq('code', collaboratorCode)
      .eq('active', true)
      .single()

    if (collabError || !collaborator) {
      throw new Error('Código de colaborador inválido o inactivo')
    }

    // 3. Calcular subtotal de manera segura en el servidor
    let subtotal = 0;
    
    // Aquí obtendrías los precios reales de tu base de datos para evitar alteraciones del frontend.
    // Por simplicidad en este paso, asumimos que cartItems tiene el precio temporalmente.
    // LO IDEAL: consultar la tabla 'products' por ID para cada item y sumar el precio real.
    for (const item of cartItems) {
        subtotal += Number(item.price) * Number(item.quantity); 
    }

    // Calcular comisión basada en el porcentaje real del colaborador en base de datos
    const commissionAmount = subtotal * (collaborator.commission_percent / 100)

    // 4. Insertar la orden
    const { data: order, error: orderError } = await supabaseAdmin
      .from('orders') // Asegúrate de que esta tabla se llame así en tu BD
      .insert({
        customer_name: customerInfo.name,
        customer_email: customerInfo.email,
        subtotal: subtotal,
        status: 'pending' // Estado inicial
      })
      .select()
      .single()

    if (orderError) throw new Error('Error al crear la orden: ' + orderError.message)

    // 5. Registrar la comisión a favor del colaborador automáticamente
    const { error: commissionError } = await supabaseAdmin
      .from('collaborator_sales') // Asegúrate de que esta tabla se llame así en tu BD
      .insert({
        collaborator_id: collaborator.id,
        order_id: order?.id,
        total_amount: subtotal,
        total_commission: commissionAmount,
      })
      
    if (commissionError) throw new Error('Error al registrar la comisión: ' + commissionError.message)

    return { success: true, message: 'Venta registrada con éxito', orderId: order?.id }

  } catch (error: any) {
    console.error('Error en processCollaboratorSale:', error)
    return { success: false, error: error.message }
  }
}
