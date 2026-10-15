-- Migration: 20261015_data_cleanup_and_typo.sql
-- Infinite Smells QA Data Cleanup & Typo Fix

-- 1. Eliminar cotización #3 del cliente "PRUEBA QA2" (y sus items asociados)
DELETE FROM order_items
WHERE order_id IN (
  SELECT id FROM orders
  WHERE (order_number = 3 OR customer_name ILIKE '%PRUEBA QA2%')
    AND (notes ILIKE '%[COTIZACION%' OR customer_name ILIKE '%PRUEBA QA2%')
);

DELETE FROM orders
WHERE (order_number = 3 OR customer_name ILIKE '%PRUEBA QA2%')
  AND (notes ILIKE '%[COTIZACION%' OR customer_name ILIKE '%PRUEBA QA2%');

-- 2. Eliminar productos "PRUEBA QA2" (SKU PRUEBA-QA2) y "PRUEBA QA" (y dependencias de inventario/costos)
DELETE FROM inventory
WHERE product_id IN (
  SELECT id FROM products
  WHERE sku IN ('PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%PRUEBA QA%'
);

DELETE FROM product_costs
WHERE product_id IN (
  SELECT id FROM products
  WHERE sku IN ('PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%PRUEBA QA%'
);

DELETE FROM products
WHERE sku IN ('PRUEBA-QA2', 'PRUEBA QA') OR name ILIKE '%PRUEBA QA%';

-- 3. Eliminar proveedor "PRUEBA QA2"
DELETE FROM suppliers
WHERE name ILIKE '%PRUEBA QA2%' OR contact_name ILIKE '%PRUEBA QA2%';

-- 4. Eliminar cliente "PRUEBA QA2"
DELETE FROM customers
WHERE name ILIKE '%PRUEBA QA2%' OR email ILIKE '%PRUEBA QA2%';

-- 5. Eliminar categoría "PRUEBA QA2"
DELETE FROM categories
WHERE name ILIKE '%PRUEBA QA2%' OR slug ILIKE '%prueba-qa2%';

-- 6. Corregir typo en producto "Al fursan blanco": marca LATAFFA -> LATTAFA
UPDATE products
SET brand = 'LATTAFA'
WHERE (name ILIKE '%Al fursan blanco%' OR name ILIKE '%Al Fursan%')
  AND (brand ILIKE '%LATAFFA%' OR brand = 'LATAFFA');
