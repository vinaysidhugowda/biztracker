const fs = require('fs');
const path = require('path');
const { pool } = require('./connection');

// CSV file path - try multiple locations
const CSV_PATHS = [
  process.env.CSV_PATH,
  path.join(__dirname, '../../../brand list.csv'),
  'C:\\Users\\cool\\OneDrive\\Desktop\\brand list.csv',
  path.join(process.cwd(), 'brand list.csv')
].filter(Boolean);

let CSV_PATH = null;
for (const csvPath of CSV_PATHS) {
  if (fs.existsSync(csvPath)) {
    CSV_PATH = csvPath;
    break;
  }
}

// Category mapping from CSV to database
const CATEGORY_MAP = {
  'BEER': 'BEER',
  'BRANDY': 'BRANDY',
  'GIN': 'GIN',
  'LIQUEUR': 'LIQUEUR',
  'RTD': 'RTD',
  'RUM': 'RUM',
  'TEQUILA': 'TEQUILA',
  'VODKA': 'VODKA',
  'WHISKY': 'WHISKY',
  'WINE': 'WINE'
};

async function migrateBrandsFromCSV() {
  try {
    console.log('Starting CSV brand migration...');
    
    // Check if CSV file exists
    if (!CSV_PATH || !fs.existsSync(CSV_PATH)) {
      console.error('CSV file not found. Tried the following locations:');
      CSV_PATHS.forEach(p => console.error(`  - ${p}`));
      console.error('\nPlease ensure the CSV file exists at one of these locations or set CSV_PATH environment variable.');
      process.exit(1);
    }
    
    console.log(`Using CSV file: ${CSV_PATH}`);

    // Ensure the brands table has all required columns
    console.log('Ensuring brands table has required columns...');
    try {
      await pool.query(`
        ALTER TABLE brands 
        ADD COLUMN IF NOT EXISTS size VARCHAR(50) DEFAULT '750ml',
        ADD COLUMN IF NOT EXISTS ob INTEGER DEFAULT 0,
        ADD COLUMN IF NOT EXISTS invoice_price DECIMAL(15,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS mrp_price DECIMAL(15,2) DEFAULT 0,
        ADD COLUMN IF NOT EXISTS selling_price DECIMAL(15,2) DEFAULT 0
      `);
      console.log('✓ Brands table columns verified');
    } catch (error) {
      console.error('Error ensuring brands table columns:', error.message);
      throw error;
    }

    // Read CSV file
    const csvContent = fs.readFileSync(CSV_PATH, 'utf8');
    const lines = csvContent.split('\n').filter(line => line.trim().length > 0);
    
    // Skip header row
    const dataLines = lines.slice(1);
    
    console.log(`Found ${dataLines.length} brand entries in CSV`);

    // Ensure categories exist in database (create if they don't)
    const categoryNames = ['BRANDY', 'WHISKY', 'RUM', 'GIN', 'VODKA', 'LIQUEUR', 'RTD', 'TEQUILA', 'WINE', 'BEER'];
    
    console.log('Ensuring categories exist in database...');
    for (const catName of categoryNames) {
      await pool.query(
        'INSERT INTO stock_categories (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
        [catName, `${catName} brands`]
      );
    }
    console.log('✓ Categories verified');
    
    // Get category IDs from database
    const categoryResult = await pool.query(
      'SELECT id, name FROM stock_categories WHERE name = ANY($1)',
      [categoryNames]
    );
    
    const categoryMap = {};
    categoryResult.rows.forEach(cat => {
      categoryMap[cat.name] = cat.id;
    });

    console.log(`Found ${categoryResult.rows.length} categories in database`);
    
    // Verify all categories exist
    const missingCategories = categoryNames.filter(name => !categoryMap[name]);
    if (missingCategories.length > 0) {
      console.error(`Error: Missing categories in database: ${missingCategories.join(', ')}`);
      console.error('Please run the main migration first: npm run migrate');
      process.exit(1);
    }

    // Start transaction
    await pool.query('BEGIN');

    let inserted = 0;
    let skipped = 0;
    let errors = 0;

    try {
      for (let i = 0; i < dataLines.length; i++) {
        const line = dataLines[i].trim();
        if (!line) continue;

        // Parse CSV line (handle commas in brand names)
        const parts = [];
        let currentPart = '';
        let inQuotes = false;

        for (let j = 0; j < line.length; j++) {
          const char = line[j];
          if (char === '"') {
            inQuotes = !inQuotes;
          } else if (char === ',' && !inQuotes) {
            parts.push(currentPart.trim());
            currentPart = '';
          } else {
            currentPart += char;
          }
        }
        parts.push(currentPart.trim());

        // Ensure we have 3 parts: brands, ml, category
        if (parts.length < 3) {
          console.warn(`Skipping line ${i + 2}: Invalid format - ${line.substring(0, 50)}...`);
          errors++;
          continue;
        }

        const brandName = parts[0].replace(/^"|"$/g, '').trim();
        const ml = parts[1].trim();
        const category = parts[2].replace(/^"|"$/g, '').trim().toUpperCase();

        // Skip if brand name is empty
        if (!brandName) {
          skipped++;
          continue;
        }

        // Map category
        const dbCategory = CATEGORY_MAP[category];
        if (!dbCategory) {
          console.warn(`Skipping line ${i + 2}: Unknown category "${category}"`);
          errors++;
          continue;
        }

        const categoryId = categoryMap[dbCategory];
        if (!categoryId) {
          console.warn(`Skipping line ${i + 2}: Category "${dbCategory}" not found in database`);
          errors++;
          continue;
        }

        // Format size
        const size = ml ? `${ml}ml` : '750ml';

        // Check if brand already exists in this category
        const existing = await pool.query(
          'SELECT id FROM brands WHERE category_id = $1 AND name = $2',
          [categoryId, brandName]
        );

        if (existing.rows.length > 0) {
          skipped++;
          continue;
        }

        // Insert brand
        try {
          await pool.query(
            `INSERT INTO brands (category_id, name, size, current_count, ob, invoice_price, mrp_price, selling_price)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [categoryId, brandName, size, 0, 0, 0, 0, 0]
          );
          inserted++;
          
          if (inserted % 100 === 0) {
            console.log(`  Processed ${inserted} brands...`);
          }
        } catch (error) {
          if (error.code === '23505') { // Unique violation
            skipped++;
          } else {
            console.error(`Error inserting brand "${brandName}":`, error.message);
            errors++;
          }
        }
      }

      await pool.query('COMMIT');
      
      console.log('\n✓ CSV migration completed successfully!');
      console.log(`  - Inserted: ${inserted} brands`);
      console.log(`  - Skipped (duplicates): ${skipped} brands`);
      console.log(`  - Errors: ${errors} entries`);
      
      process.exit(0);
    } catch (error) {
      await pool.query('ROLLBACK');
      throw error;
    }
  } catch (error) {
    console.error('\n✗ Migration failed:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrateBrandsFromCSV();

