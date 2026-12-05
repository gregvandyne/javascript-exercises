// Molecule Workshop's chemistry (labkit/activities/molecule-workshop): atoms, bonds, formulas, which molecule a set of
// bonded atoms is, and a 3D shape to show it in. Pure: no page, no drawing. The build inlines it into the page (the
// "export" words are taken out); tests/unit/labkit-models.test.js loads it as it is.

/** The atoms on the bench: symbol, how many bonds it makes (its valence), its color and size for drawing. */
export const ELEMENTS = {
  H: { valence: 1, color: '#F4F1E6', edge: '#B9B4A3', r: 0.62, name: 'hydrogen' },
  C: { valence: 4, color: '#3B3A35', edge: '#141414', r: 0.9, name: 'carbon' },
  N: { valence: 3, color: '#3D7FE0', edge: '#1F4F99', r: 0.86, name: 'nitrogen' },
  O: { valence: 2, color: '#E5483B', edge: '#A12A20', r: 0.84, name: 'oxygen' },
  F: { valence: 1, color: '#9FE06A', edge: '#5C9A2C', r: 0.78, name: 'fluorine' },
  Cl: { valence: 1, color: '#3FC08A', edge: '#1F7A52', r: 0.92, name: 'chlorine' },
  Br: { valence: 1, color: '#B4432F', edge: '#6E2117', r: 0.98, name: 'bromine' },
  I: { valence: 1, color: '#8A4FC2', edge: '#552A80', r: 1.04, name: 'iodine' },
  S: { valence: 2, color: '#FFD23F', edge: '#C99A00', r: 0.95, name: 'sulfur' },
  P: { valence: 3, color: '#FF9A3C', edge: '#B8641A', r: 0.95, name: 'phosphorus' },
};
export const SYMBOLS = Object.keys(ELEMENTS);

/**
 * The molecules the workshop knows: [key, common name (English; the strings have the others), the formula as people
 * usually write it (NH3, not the sorted H3N), how it is put together]. The last is a short line notation: atoms by
 * symbol, = a double bond and # a triple, ( ) a branch, a digit opens and closes a ring, [H] a hydrogen on its own;
 * every other hydrogen is filled in to each atom's valence. The sorted formula and the signature (below) are worked out
 * from it, so two molecules with one formula (isomers) are told apart and nothing is typed twice.
 */
const NAMES = [
  // elements
  ['hydrogen', 'Hydrogen', 'H2', '[H][H]'], ['oxygen', 'Oxygen', 'O2', 'O=O'], ['nitrogen', 'Nitrogen', 'N2', 'N#N'],
  ['fluorine', 'Fluorine', 'F2', 'FF'], ['chlorine', 'Chlorine', 'Cl2', 'ClCl'], ['bromine', 'Bromine', 'Br2', 'BrBr'],
  ['iodine', 'Iodine', 'I2', 'II'],
  // small molecules without carbon (and a few with one carbon and no hydrogen)
  ['water', 'Water', 'H2O', 'O'], ['peroxide', 'Hydrogen peroxide', 'H2O2', 'OO'], ['ammonia', 'Ammonia', 'NH3', 'N'],
  ['hydrazine', 'Hydrazine', 'N2H4', 'NN'], ['diazene', 'Diazene', 'N2H2', 'N=N'], ['hydroxylamine', 'Hydroxylamine', 'NH2OH', 'NO'],
  ['nitroxyl', 'Nitroxyl', 'HNO', 'N=O'], ['methane', 'Methane', 'CH4', 'C'], ['hcl', 'Hydrogen chloride', 'HCl', 'Cl'],
  ['hf', 'Hydrogen fluoride', 'HF', 'F'], ['hbr', 'Hydrogen bromide', 'HBr', 'Br'], ['hi', 'Hydrogen iodide', 'HI', 'I'],
  ['h2s', 'Hydrogen sulfide', 'H2S', 'S'], ['phosphine', 'Phosphine', 'PH3', 'P'], ['co2', 'Carbon dioxide', 'CO2', 'O=C=O'],
  ['hcn', 'Hydrogen cyanide', 'HCN', 'C#N'], ['cs2', 'Carbon disulfide', 'CS2', 'S=C=S'],
  ['hocl', 'Hypochlorous acid', 'HOCl', 'OCl'], ['of2', 'Oxygen difluoride', 'OF2', 'FOF'],
  ['nf3', 'Nitrogen trifluoride', 'NF3', 'FN(F)F'], ['ncl3', 'Nitrogen trichloride', 'NCl3', 'ClN(Cl)Cl'],
  ['pcl3', 'Phosphorus trichloride', 'PCl3', 'ClP(Cl)Cl'], ['cl2o', 'Dichlorine monoxide', 'Cl2O', 'ClOCl'],
  ['scl2', 'Sulfur dichloride', 'SCl2', 'ClSCl'],
  // one carbon
  ['methanol', 'Methanol', 'CH3OH', 'CO'], ['formaldehyde', 'Formaldehyde', 'CH2O', 'C=O'],
  ['formic', 'Formic acid', 'HCOOH', 'C(=O)O'], ['chloromethane', 'Chloromethane', 'CH3Cl', 'CCl'],
  ['dcm', 'Dichloromethane', 'CH2Cl2', 'ClCCl'], ['chloroform', 'Chloroform', 'CHCl3', 'ClC(Cl)Cl'],
  ['ccl4', 'Carbon tetrachloride', 'CCl4', 'ClC(Cl)(Cl)Cl'], ['fluoromethane', 'Fluoromethane', 'CH3F', 'CF'],
  ['cf4', 'Carbon tetrafluoride', 'CF4', 'FC(F)(F)F'], ['bromomethane', 'Bromomethane', 'CH3Br', 'CBr'],
  ['iodomethane', 'Iodomethane', 'CH3I', 'CI'], ['methylamine', 'Methylamine', 'CH3NH2', 'CN'],
  ['methanethiol', 'Methanethiol', 'CH3SH', 'CS'], ['phosgene', 'Phosgene', 'COCl2', 'ClC(Cl)=O'],
  ['urea', 'Urea', 'CO(NH2)2', 'NC(N)=O'], ['carbonic', 'Carbonic acid', 'H2CO3', 'OC(O)=O'],
  ['formamide', 'Formamide', 'HCONH2', 'NC=O'], ['clcn', 'Cyanogen chloride', 'ClCN', 'ClC#N'],
  ['methanimine', 'Methanimine', 'CH2NH', 'C=N'],
  // two carbons
  ['ethane', 'Ethane', 'C2H6', 'CC'], ['ethene', 'Ethene', 'C2H4', 'C=C'], ['ethyne', 'Ethyne', 'C2H2', 'C#C'],
  ['ethanol', 'Ethanol', 'C2H5OH', 'CCO'], ['ether', 'Dimethyl ether', 'CH3OCH3', 'COC'],
  ['acetaldehyde', 'Acetaldehyde', 'CH3CHO', 'CC=O'], ['acetic', 'Acetic acid', 'CH3COOH', 'CC(=O)O'],
  ['methylformate', 'Methyl formate', 'HCOOCH3', 'COC=O'], ['glycol', 'Ethylene glycol', 'HOCH2CH2OH', 'OCCO'],
  ['ethylamine', 'Ethylamine', 'C2H5NH2', 'CCN'], ['dimethylamine', 'Dimethylamine', '(CH3)2NH', 'CNC'],
  ['acetonitrile', 'Acetonitrile', 'CH3CN', 'CC#N'], ['vinylchloride', 'Vinyl chloride', 'C2H3Cl', 'C=CCl'],
  ['chloroethane', 'Chloroethane', 'C2H5Cl', 'CCCl'], ['dce11', '1,1-Dichloroethane', 'CH3CHCl2', 'CC(Cl)Cl'],
  ['dce12', '1,2-Dichloroethane', 'ClCH2CH2Cl', 'ClCCCl'], ['acetamide', 'Acetamide', 'CH3CONH2', 'CC(N)=O'],
  ['ethanethiol', 'Ethanethiol', 'C2H5SH', 'CCS'], ['dms', 'Dimethyl sulfide', '(CH3)2S', 'CSC'],
  ['cyanogen', 'Cyanogen', 'C2N2', 'N#CC#N'], ['ketene', 'Ketene', 'CH2CO', 'C=C=O'],
  ['oxirane', 'Ethylene oxide', 'C2H4O', 'C1CO1'], ['glycine', 'Glycine', 'NH2CH2COOH', 'NCC(=O)O'],
  ['oxalic', 'Oxalic acid', 'HOOCCOOH', 'OC(=O)C(=O)O'], ['glyoxal', 'Glyoxal', 'OHCCHO', 'O=CC=O'],
  // three carbons
  ['propane', 'Propane', 'C3H8', 'CCC'], ['propene', 'Propene', 'C3H6', 'C=CC'], ['propyne', 'Propyne', 'C3H4', 'C#CC'],
  ['allene', 'Allene', 'C3H4', 'C=C=C'], ['cyclopropane', 'Cyclopropane', 'C3H6', 'C1CC1'],
  ['propanol1', '1-Propanol', 'C3H7OH', 'CCCO'], ['propanol2', '2-Propanol', '(CH3)2CHOH', 'CC(C)O'],
  ['methoxyethane', 'Methoxyethane', 'CH3OC2H5', 'CCOC'], ['acetone', 'Acetone', 'CH3COCH3', 'CC(C)=O'],
  ['propanal', 'Propanal', 'C2H5CHO', 'CCC=O'], ['propanoic', 'Propanoic acid', 'C2H5COOH', 'CCC(=O)O'],
  ['glycerol', 'Glycerol', 'C3H5(OH)3', 'OCC(O)CO'], ['alanine', 'Alanine', 'C3H7NO2', 'CC(N)C(=O)O'],
  ['acrylonitrile', 'Acrylonitrile', 'CH2CHCN', 'C=CC#N'], ['trimethylamine', 'Trimethylamine', '(CH3)3N', 'CN(C)C'],
  ['lactic', 'Lactic acid', 'C3H6O3', 'CC(O)C(=O)O'], ['methylacetate', 'Methyl acetate', 'CH3COOCH3', 'CC(=O)OC'],
  ['acrolein', 'Acrolein', 'CH2CHCHO', 'C=CC=O'],
  // four carbons
  ['butane', 'Butane', 'C4H10', 'CCCC'], ['isobutane', 'Isobutane', 'C4H10', 'CC(C)C'], ['butene1', '1-Butene', 'C4H8', 'C=CCC'],
  ['butene2', '2-Butene', 'C4H8', 'CC=CC'], ['isobutene', 'Isobutene', 'C4H8', 'C=C(C)C'],
  ['cyclobutane', 'Cyclobutane', 'C4H8', 'C1CCC1'], ['butadiene', '1,3-Butadiene', 'C4H6', 'C=CC=C'],
  ['butanol1', '1-Butanol', 'C4H9OH', 'CCCCO'], ['tbutanol', 'tert-Butanol', '(CH3)3COH', 'CC(C)(C)O'],
  ['diethylether', 'Diethyl ether', '(C2H5)2O', 'CCOCC'], ['butanone', 'Butanone', 'C4H8O', 'CCC(C)=O'],
  ['butanoic', 'Butanoic acid', 'C3H7COOH', 'CCCC(=O)O'], ['ethylacetate', 'Ethyl acetate', 'CH3COOC2H5', 'CCOC(C)=O'],
  // five carbons
  ['pentane', 'Pentane', 'C5H12', 'CCCCC'], ['isopentane', 'Isopentane', 'C5H12', 'CCC(C)C'],
  ['neopentane', 'Neopentane', 'C5H12', 'CC(C)(C)C'], ['cyclopentane', 'Cyclopentane', 'C5H10', 'C1CCCC1'],
  ['furan', 'Furan', 'C4H4O', 'C1=CC=CO1'], ['pyridine', 'Pyridine', 'C5H5N', 'C1=CC=NC=C1'],
  // six carbons and more
  ['hexane', 'Hexane', 'C6H14', 'CCCCCC'], ['methylpentane2', '2-Methylpentane', 'C6H14', 'CC(C)CCC'],
  ['methylpentane3', '3-Methylpentane', 'C6H14', 'CCC(C)CC'], ['dimethylbutane22', '2,2-Dimethylbutane', 'C6H14', 'CC(C)(C)CC'],
  ['dimethylbutane23', '2,3-Dimethylbutane', 'C6H14', 'CC(C)C(C)C'], ['cyclohexane', 'Cyclohexane', 'C6H12', 'C1CCCCC1'],
  ['benzene', 'Benzene', 'C6H6', 'C1=CC=CC=C1'], ['phenol', 'Phenol', 'C6H5OH', 'OC1=CC=CC=C1'],
  ['toluene', 'Toluene', 'C6H5CH3', 'CC1=CC=CC=C1'], ['aniline', 'Aniline', 'C6H5NH2', 'NC1=CC=CC=C1'],
  ['chlorobenzene', 'Chlorobenzene', 'C6H5Cl', 'ClC1=CC=CC=C1'], ['benzoic', 'Benzoic acid', 'C6H5COOH', 'OC(=O)C1=CC=CC=C1'],
  ['octane', 'Octane', 'C8H18', 'CCCCCCCC'], ['aspirin', 'Aspirin', 'C9H8O4', 'CC(=O)OC1=CC=CC=C1C(=O)O'],
  ['caffeine', 'Caffeine', 'C8H10N4O2', 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C'],
  // more small molecules without carbon
  ['clf', 'Chlorine monofluoride', 'ClF', 'ClF'], ['brf', 'Bromine monofluoride', 'BrF', 'BrF'], ['brcl', 'Bromine monochloride', 'BrCl', 'BrCl'],
  ['icl', 'Iodine monochloride', 'ICl', 'ICl'], ['ibr', 'Iodine monobromide', 'IBr', 'IBr'], ['if', 'Iodine monofluoride', 'IF', 'IF'],
  ['hobr', 'Hypobromous acid', 'HOBr', 'OBr'], ['hoi', 'Hypoiodous acid', 'HOI', 'OI'], ['hof', 'Hypofluorous acid', 'HOF', 'OF'],
  ['hno2', 'Nitrous acid', 'HNO2', 'ON=O'], ['chloramine', 'Chloramine', 'NH2Cl', 'NCl'], ['dichloramine', 'Dichloramine', 'NHCl2', 'ClNCl'],
  ['n2f2', 'Dinitrogen difluoride', 'N2F2', 'FN=NF'], ['sf2', 'Sulfur difluoride', 'SF2', 'FSF'], ['s2cl2', 'Disulfur dichloride', 'S2Cl2', 'ClSSCl'],
  ['disulfane', 'Hydrogen disulfide', 'H2S2', 'SS'], ['pf3', 'Phosphorus trifluoride', 'PF3', 'FP(F)F'], ['pbr3', 'Phosphorus tribromide', 'PBr3', 'BrP(Br)Br'],
  ['pi3', 'Phosphorus triiodide', 'PI3', 'IP(I)I'], ['diphosphine', 'Diphosphine', 'P2H4', 'PP'],
  // one carbon, more
  ['ocs', 'Carbonyl sulfide', 'OCS', 'O=C=S'], ['cbr4', 'Carbon tetrabromide', 'CBr4', 'BrC(Br)(Br)Br'], ['ci4', 'Carbon tetraiodide', 'CI4', 'IC(I)(I)I'],
  ['brcn', 'Cyanogen bromide', 'BrCN', 'BrC#N'], ['fcn', 'Cyanogen fluoride', 'FCN', 'FC#N'], ['icn', 'Cyanogen iodide', 'ICN', 'IC#N'],
  ['cof2', 'Carbonyl fluoride', 'COF2', 'FC(F)=O'], ['thiophosgene', 'Thiophosgene', 'CSCl2', 'ClC(Cl)=S'], ['thiourea', 'Thiourea', 'CS(NH2)2', 'NC(N)=S'],
  ['cyanamide', 'Cyanamide', 'NH2CN', 'NC#N'], ['isocyanic', 'Isocyanic acid', 'HNCO', 'N=C=O'], ['isothiocyanic', 'Isothiocyanic acid', 'HNCS', 'N=C=S'],
  ['methanediol', 'Methanediol', 'CH2(OH)2', 'OCO'], ['performic', 'Performic acid', 'HCOOOH', 'OOC=O'], ['thioformaldehyde', 'Thioformaldehyde', 'CH2S', 'C=S'],
  ['fluoroform', 'Fluoroform', 'CHF3', 'FC(F)F'], ['dfm', 'Difluoromethane', 'CH2F2', 'FCF'], ['bromoform', 'Bromoform', 'CHBr3', 'BrC(Br)Br'],
  ['dibromomethane', 'Dibromomethane', 'CH2Br2', 'BrCBr'], ['iodoform', 'Iodoform', 'CHI3', 'IC(I)I'], ['diiodomethane', 'Diiodomethane', 'CH2I2', 'ICI'],
  ['cfc12', 'Dichlorodifluoromethane', 'CCl2F2', 'FC(F)(Cl)Cl'], ['cfc11', 'Trichlorofluoromethane', 'CCl3F', 'FC(Cl)(Cl)Cl'],
  ['hcfc22', 'Chlorodifluoromethane', 'CHClF2', 'FC(F)Cl'], ['chlorofluoromethane', 'Chlorofluoromethane', 'CH2ClF', 'FCCl'],
  ['bromochloromethane', 'Bromochloromethane', 'CH2BrCl', 'BrCCl'], ['methylhydrazine', 'Methylhydrazine', 'CH3NHNH2', 'CNN'],
  ['nitrosomethane', 'Nitrosomethane', 'CH3NO', 'CN=O'], ['methylphosphine', 'Methylphosphine', 'CH3PH2', 'CP'],
  // two and three carbons, more
  ['halothane', 'Halothane', 'C2HBrClF3', 'FC(F)(F)C(Cl)Br'], ['pce', 'Tetrachloroethene', 'C2Cl4', 'ClC(Cl)=C(Cl)Cl'], ['tce', 'Trichloroethene', 'C2HCl3', 'ClC=C(Cl)Cl'],
  ['tca', '1,1,1-Trichloroethane', 'CH3CCl3', 'CC(Cl)(Cl)Cl'], ['bromoethane', 'Bromoethane', 'C2H5Br', 'CCBr'], ['iodoethane', 'Iodoethane', 'C2H5I', 'CCI'],
  ['fluoroethane', 'Fluoroethane', 'C2H5F', 'CCF'], ['vinylfluoride', 'Vinyl fluoride', 'C2H3F', 'C=CF'], ['vinylidenechloride', 'Vinylidene chloride', 'C2H2Cl2', 'C=C(Cl)Cl'],
  ['dce12ene', '1,2-Dichloroethene', 'C2H2Cl2', 'ClC=CCl'], ['tfe', 'Tetrafluoroethene', 'C2F4', 'FC(F)=C(F)F'], ['chloropropane1', '1-Chloropropane', 'C3H7Cl', 'CCCCl'],
  ['chloropropane2', '2-Chloropropane', 'C3H7Cl', 'CC(C)Cl'], ['allylchloride', 'Allyl chloride', 'C3H5Cl', 'C=CCCl'],
  ['ethylformate', 'Ethyl formate', 'HCOOC2H5', 'CCOC=O'], ['methylpropanoate', 'Methyl propanoate', 'C2H5COOCH3', 'CCC(=O)OC'],
  ['vinylacetate', 'Vinyl acetate', 'CH3COOC2H3', 'CC(=O)OC=C'], ['aceticanhydride', 'Acetic anhydride', '(CH3CO)2O', 'CC(=O)OC(C)=O'],
  ['propyleneglycol', 'Propylene glycol', 'C3H8O2', 'CC(O)CO'], ['allylalcohol', 'Allyl alcohol', 'C3H5OH', 'C=CCO'], ['propargylalcohol', 'Propargyl alcohol', 'C3H3OH', 'C#CCO'],
  ['oxetane', 'Oxetane', 'C3H6O', 'C1COC1'], ['crotonaldehyde', 'Crotonaldehyde', 'C4H6O', 'CC=CC=O'], ['mvk', 'Methyl vinyl ketone', 'C4H6O', 'C=CC(C)=O'],
  ['acrylic', 'Acrylic acid', 'C2H3COOH', 'C=CC(=O)O'], ['pyruvic', 'Pyruvic acid', 'C3H4O3', 'CC(=O)C(=O)O'], ['malonic', 'Malonic acid', 'C3H4O4', 'OC(=O)CC(=O)O'],
  ['glycolic', 'Glycolic acid', 'C2H4O3', 'OCC(=O)O'], ['peracetic', 'Peracetic acid', 'C2H4O3', 'CC(=O)OO'], ['glyoxylic', 'Glyoxylic acid', 'C2H2O3', 'O=CC(=O)O'],
  ['glyceraldehyde', 'Glyceraldehyde', 'C3H6O3', 'OCC(O)C=O'], ['dha', 'Dihydroxyacetone', 'C3H6O3', 'OCC(=O)CO'], ['hydroxyacetone', 'Hydroxyacetone', 'C3H6O2', 'CC(=O)CO'],
  ['propylamine', 'Propylamine', 'C3H7NH2', 'CCCN'], ['isopropylamine', 'Isopropylamine', 'C3H7NH2', 'CC(C)N'], ['ethylenediamine', 'Ethylenediamine', 'C2H4(NH2)2', 'NCCN'],
  ['ethanolamine', 'Ethanolamine', 'C2H7NO', 'NCCO'], ['aziridine', 'Aziridine', 'C2H5N', 'C1CN1'], ['azetidine', 'Azetidine', 'C3H7N', 'C1CNC1'],
  ['thiirane', 'Thiirane', 'C2H4S', 'C1CS1'], ['dmds', 'Dimethyl disulfide', 'CH3SSCH3', 'CSSC'], ['dmf', 'Dimethylformamide', 'C3H7NO', 'CN(C)C=O'],
  ['nma', 'N-Methylacetamide', 'C3H7NO', 'CNC(C)=O'], ['propanamide', 'Propanamide', 'C3H7NO', 'CCC(N)=O'], ['acrylamide', 'Acrylamide', 'C3H5NO', 'C=CC(N)=O'],
  ['propionitrile', 'Propionitrile', 'C2H5CN', 'CCC#N'], ['malononitrile', 'Malononitrile', 'CH2(CN)2', 'N#CCC#N'], ['methylisocyanate', 'Methyl isocyanate', 'CH3NCO', 'CN=C=O'],
  ['trimethylphosphine', 'Trimethylphosphine', '(CH3)3P', 'CP(C)C'], ['betaalanine', 'Beta-alanine', 'C3H7NO2', 'NCCC(=O)O'], ['sarcosine', 'Sarcosine', 'C3H7NO2', 'CNCC(=O)O'],
  ['cyclopropene', 'Cyclopropene', 'C3H4', 'C1=CC1'],
  // four and five carbons, more
  ['butanol2', '2-Butanol', 'C4H9OH', 'CCC(C)O'], ['isobutanol', 'Isobutanol', 'C4H9OH', 'CC(C)CO'], ['pentanol1', '1-Pentanol', 'C5H11OH', 'CCCCCO'],
  ['mtbe', 'Methyl tert-butyl ether', 'C5H12O', 'COC(C)(C)C'], ['thf', 'Tetrahydrofuran', 'C4H8O', 'C1CCOC1'], ['dioxane', '1,4-Dioxane', 'C4H8O2', 'C1COCCO1'],
  ['thp', 'Tetrahydropyran', 'C5H10O', 'C1CCOCC1'], ['butanal', 'Butanal', 'C3H7CHO', 'CCCC=O'], ['isobutanal', 'Isobutyraldehyde', 'C4H8O', 'CC(C)C=O'],
  ['pentanal', 'Pentanal', 'C4H9CHO', 'CCCCC=O'], ['pentanone2', '2-Pentanone', 'C5H10O', 'CCCC(C)=O'], ['pentanone3', '3-Pentanone', 'C5H10O', 'CCC(=O)CC'],
  ['succinic', 'Succinic acid', 'C4H6O4', 'OC(=O)CCC(=O)O'], ['isobutyric', 'Isobutyric acid', 'C4H8O2', 'CC(C)C(=O)O'], ['pentanoic', 'Pentanoic acid', 'C4H9COOH', 'CCCCC(=O)O'],
  ['acetylacetone', 'Acetylacetone', 'C5H8O2', 'CC(=O)CC(C)=O'], ['diacetyl', 'Diacetyl', 'C4H6O2', 'CC(=O)C(C)=O'], ['tartaric', 'Tartaric acid', 'C4H6O6', 'OC(C(O)C(=O)O)C(=O)O'],
  ['fumaric', 'Fumaric acid', 'C4H4O4', 'OC(=O)C=CC(=O)O'], ['ribose', 'Ribose (open chain)', 'C5H10O5', 'OCC(O)C(O)C(O)C=O'],
  ['diethylamine', 'Diethylamine', '(C2H5)2NH', 'CCNCC'], ['pyrrolidine', 'Pyrrolidine', 'C4H9N', 'C1CCNC1'], ['piperidine', 'Piperidine', 'C5H11N', 'C1CCNCC1'],
  ['morpholine', 'Morpholine', 'C4H9NO', 'C1COCCN1'], ['piperazine', 'Piperazine', 'C4H10N2', 'C1CNCCN1'], ['pyrrole', 'Pyrrole', 'C4H5N', 'C1=CNC=C1'],
  ['imidazole', 'Imidazole', 'C3H4N2', 'C1=CN=CN1'], ['pyrazole', 'Pyrazole', 'C3H4N2', 'C1=CNN=C1'], ['pyrimidine', 'Pyrimidine', 'C4H4N2', 'C1=CN=CN=C1'],
  ['pyrazine', 'Pyrazine', 'C4H4N2', 'C1=CN=CC=N1'], ['pyridazine', 'Pyridazine', 'C4H4N2', 'C1=CC=NN=C1'], ['thiophene', 'Thiophene', 'C4H4S', 'C1=CSC=C1'],
  ['gaba', 'GABA', 'C4H9NO2', 'NCCCC(=O)O'],
  ['pentene1', '1-Pentene', 'C5H10', 'C=CCCC'], ['pentene2', '2-Pentene', 'C5H10', 'CC=CCC'], ['mb2ene1', '2-Methyl-1-butene', 'C5H10', 'C=C(C)CC'],
  ['mb2ene2', '2-Methyl-2-butene', 'C5H10', 'CC=C(C)C'], ['mb3ene1', '3-Methyl-1-butene', 'C5H10', 'C=CC(C)C'], ['butyne1', '1-Butyne', 'C4H6', 'C#CCC'],
  ['butyne2', '2-Butyne', 'C4H6', 'CC#CC'], ['isoprene', 'Isoprene', 'C5H8', 'C=CC(C)=C'], ['diacetylene', 'Diacetylene', 'C4H2', 'C#CC#C'],
  ['vinylacetylene', 'Vinylacetylene', 'C4H4', 'C=CC#C'], ['cyclobutene', 'Cyclobutene', 'C4H6', 'C1=CCC1'], ['cyclopentene', 'Cyclopentene', 'C5H8', 'C1=CCCC1'],
  // six carbons and more, more
  ['heptane', 'Heptane', 'C7H16', 'CCCCCCC'], ['methylhexane2', '2-Methylhexane', 'C7H16', 'CC(C)CCCC'], ['methylhexane3', '3-Methylhexane', 'C7H16', 'CCC(C)CCC'],
  ['dmp22', '2,2-Dimethylpentane', 'C7H16', 'CC(C)(C)CCC'], ['dmp23', '2,3-Dimethylpentane', 'C7H16', 'CC(C)C(C)CC'], ['dmp24', '2,4-Dimethylpentane', 'C7H16', 'CC(C)CC(C)C'],
  ['dmp33', '3,3-Dimethylpentane', 'C7H16', 'CCC(C)(C)CC'], ['ethylpentane3', '3-Ethylpentane', 'C7H16', 'CCC(CC)CC'], ['tmb223', '2,2,3-Trimethylbutane', 'C7H16', 'CC(C)(C)C(C)C'],
  ['isooctane', 'Isooctane', 'C8H18', 'CC(C)CC(C)(C)C'], ['nonane', 'Nonane', 'C9H20', 'CCCCCCCCC'], ['decane', 'Decane', 'C10H22', 'CCCCCCCCCC'],
  ['hexene1', '1-Hexene', 'C6H12', 'C=CCCCC'], ['cyclohexene', 'Cyclohexene', 'C6H10', 'C1=CCCCC1'], ['chd13', '1,3-Cyclohexadiene', 'C6H8', 'C1=CC=CCC1'],
  ['chd14', '1,4-Cyclohexadiene', 'C6H8', 'C1=CCC=CC1'], ['methylcyclopentane', 'Methylcyclopentane', 'C6H12', 'CC1CCCC1'], ['methylcyclohexane', 'Methylcyclohexane', 'C7H14', 'CC1CCCCC1'],
  ['cycloheptane', 'Cycloheptane', 'C7H14', 'C1CCCCCC1'], ['cyclooctane', 'Cyclooctane', 'C8H16', 'C1CCCCCCC1'], ['limonene', 'Limonene', 'C10H16', 'CC1=CCC(CC1)C(C)=C'],
  ['menthol', 'Menthol', 'C10H20O', 'CC(C)C1CCC(C)CC1O'], ['triethylamine', 'Triethylamine', '(C2H5)3N', 'CCN(CC)CC'], ['ethylbutyrate', 'Ethyl butyrate', 'C6H12O2', 'CCCC(=O)OCC'],
  ['isoamylacetate', 'Isoamyl acetate', 'C7H14O2', 'CC(C)CCOC(C)=O'], ['citric', 'Citric acid', 'C6H8O7', 'OC(=O)CC(O)(CC(=O)O)C(=O)O'],
  ['glucose', 'Glucose (open chain)', 'C6H12O6', 'OCC(O)C(O)C(O)C(O)C=O'], ['fructose', 'Fructose (open chain)', 'C6H12O6', 'OCC(O)C(O)C(O)C(=O)CO'],
  // rings with benzene and friends
  ['oxylene', 'o-Xylene', 'C8H10', 'CC1=CC=CC=C1C'], ['mxylene', 'm-Xylene', 'C8H10', 'CC1=CC=CC(C)=C1'], ['pxylene', 'p-Xylene', 'C8H10', 'CC1=CC=C(C)C=C1'],
  ['ethylbenzene', 'Ethylbenzene', 'C8H10', 'CCC1=CC=CC=C1'], ['styrene', 'Styrene', 'C8H8', 'C=CC1=CC=CC=C1'], ['phenylacetylene', 'Phenylacetylene', 'C8H6', 'C#CC1=CC=CC=C1'],
  ['naphthalene', 'Naphthalene', 'C10H8', 'C1=CC=C2C=CC=CC2=C1'], ['biphenyl', 'Biphenyl', 'C12H10', 'C1=CC=C(C=C1)C1=CC=CC=C1'],
  ['fluorobenzene', 'Fluorobenzene', 'C6H5F', 'FC1=CC=CC=C1'], ['bromobenzene', 'Bromobenzene', 'C6H5Br', 'BrC1=CC=CC=C1'], ['iodobenzene', 'Iodobenzene', 'C6H5I', 'IC1=CC=CC=C1'],
  ['benzylchloride', 'Benzyl chloride', 'C6H5CH2Cl', 'ClCC1=CC=CC=C1'], ['benzylalcohol', 'Benzyl alcohol', 'C6H5CH2OH', 'OCC1=CC=CC=C1'], ['anisole', 'Anisole', 'C6H5OCH3', 'COC1=CC=CC=C1'],
  ['pcresol', 'p-Cresol', 'C7H8O', 'CC1=CC=C(O)C=C1'], ['benzaldehyde', 'Benzaldehyde', 'C6H5CHO', 'O=CC1=CC=CC=C1'], ['acetophenone', 'Acetophenone', 'C8H8O', 'CC(=O)C1=CC=CC=C1'],
  ['benzonitrile', 'Benzonitrile', 'C6H5CN', 'N#CC1=CC=CC=C1'], ['benzamide', 'Benzamide', 'C6H5CONH2', 'NC(=O)C1=CC=CC=C1'],
  ['odcb', '1,2-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=CC=C1Cl'], ['mdcb', '1,3-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=CC(Cl)=C1'], ['pdcb', '1,4-Dichlorobenzene', 'C6H4Cl2', 'ClC1=CC=C(Cl)C=C1'],
  ['catechol', 'Catechol', 'C6H4(OH)2', 'OC1=CC=CC=C1O'], ['resorcinol', 'Resorcinol', 'C6H4(OH)2', 'OC1=CC=CC(O)=C1'], ['hydroquinone', 'Hydroquinone', 'C6H4(OH)2', 'OC1=CC=C(O)C=C1'],
  ['benzoquinone', 'Benzoquinone', 'C6H4O2', 'O=C1C=CC(=O)C=C1'], ['salicylic', 'Salicylic acid', 'C7H6O3', 'OC(=O)C1=CC=CC=C1O'],
  ['terephthalic', 'Terephthalic acid', 'C8H6O4', 'OC(=O)C1=CC=C(C=C1)C(=O)O'], ['methylsalicylate', 'Methyl salicylate', 'C8H8O3', 'COC(=O)C1=CC=CC=C1O'],
  ['vanillin', 'Vanillin', 'C8H8O3', 'COC1=CC(C=O)=CC=C1O'], ['cinnamaldehyde', 'Cinnamaldehyde', 'C9H8O', 'O=CC=CC1=CC=CC=C1'],
  ['paracetamol', 'Paracetamol', 'C8H9NO2', 'CC(=O)NC1=CC=C(O)C=C1'], ['ibuprofen', 'Ibuprofen', 'C13H18O2', 'CC(C)CC1=CC=C(C=C1)C(C)C(=O)O'],
  ['indole', 'Indole', 'C8H7N', 'C1=CC=C2C(=C1)C=CN2'], ['nicotine', 'Nicotine', 'C10H14N2', 'CN1CCCC1C1=CN=CC=C1'], ['dopamine', 'Dopamine', 'C8H11NO2', 'NCCC1=CC=C(O)C(O)=C1'],
  ['histamine', 'Histamine', 'C5H9N3', 'NCCC1=CN=CN1'], ['serotonin', 'Serotonin', 'C10H12N2O', 'NCCC1=CNC2=C1C=C(O)C=C2'],
  ['thymine', 'Thymine', 'C5H6N2O2', 'CC1=CNC(=O)NC1=O'], ['uracil', 'Uracil', 'C4H4N2O2', 'O=C1C=CNC(=O)N1'], ['cytosine', 'Cytosine', 'C4H5N3O', 'NC1=NC(=O)NC=C1'],
  ['adenine', 'Adenine', 'C5H5N5', 'NC1=C2N=CNC2=NC=N1'], ['guanine', 'Guanine', 'C5H5N5O', 'NC1=NC2=C(N=CN2)C(=O)N1'], ['theobromine', 'Theobromine', 'C7H8N4O2', 'CN1C=NC2=C1C(=O)NC(=O)N2C'],
  // amino acids (no left- or right-handed forms: the workshop builds flat drawings)
  ['serine', 'Serine', 'C3H7NO3', 'NC(CO)C(=O)O'], ['cysteine', 'Cysteine', 'C3H7NO2S', 'NC(CS)C(=O)O'], ['valine', 'Valine', 'C5H11NO2', 'CC(C)C(N)C(=O)O'],
  ['leucine', 'Leucine', 'C6H13NO2', 'CC(C)CC(N)C(=O)O'], ['isoleucine', 'Isoleucine', 'C6H13NO2', 'CCC(C)C(N)C(=O)O'], ['threonine', 'Threonine', 'C4H9NO3', 'CC(O)C(N)C(=O)O'],
  ['aspartic', 'Aspartic acid', 'C4H7NO4', 'NC(CC(=O)O)C(=O)O'], ['glutamic', 'Glutamic acid', 'C5H9NO4', 'NC(CCC(=O)O)C(=O)O'], ['asparagine', 'Asparagine', 'C4H8N2O3', 'NC(=O)CC(N)C(=O)O'],
  ['glutamine', 'Glutamine', 'C5H10N2O3', 'NC(=O)CCC(N)C(=O)O'], ['phenylalanine', 'Phenylalanine', 'C9H11NO2', 'NC(CC1=CC=CC=C1)C(=O)O'],
  ['tyrosine', 'Tyrosine', 'C9H11NO3', 'NC(CC1=CC=C(O)C=C1)C(=O)O'], ['proline', 'Proline', 'C5H9NO2', 'OC(=O)C1CCCN1'], ['lysine', 'Lysine', 'C6H14N2O2', 'NCCCCC(N)C(=O)O'],
  ['methionine', 'Methionine', 'C5H11NO2S', 'CSCCC(N)C(=O)O'], ['histidine', 'Histidine', 'C6H9N3O2', 'NC(CC1=CN=CN1)C(=O)O'],
];

/** A fresh, empty build: atoms [{ id, el, x, y }] and bonds [{ a, b, order }] (a, b: atom ids; order 1-3). */
export function newBuild() { return { atoms: [], bonds: [], next: 1 }; }

export function addAtom(build, el, x = 0, y = 0) {
  if (!ELEMENTS[el]) throw new Error(`unknown element ${el}`);
  const atom = { id: build.next++, el, x, y };
  build.atoms.push(atom);
  return atom;
}

export function removeAtom(build, id) {
  build.atoms = build.atoms.filter(a => a.id !== id);
  build.bonds = build.bonds.filter(b => b.a !== id && b.b !== id);
}

/** How many bonds an atom already makes (a double bond counts 2). */
export function bondsUsed(build, id) {
  return build.bonds.reduce((n, b) => n + (b.a === id || b.b === id ? b.order : 0), 0);
}
/** How many more bonds it can make. */
export function freeBonds(build, id) {
  const a = build.atoms.find(x => x.id === id);
  return a ? ELEMENTS[a.el].valence - bondsUsed(build, id) : 0;
}
export const bondBetween = (build, a, b) => build.bonds.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;

/** Joins two atoms with a single bond, if both have a bond free and they are not joined yet. -> the bond or null. */
export function bond(build, a, b) {
  if (a === b || bondBetween(build, a, b) || freeBonds(build, a) < 1 || freeBonds(build, b) < 1) return null;
  const x = { a, b, order: 1 };
  build.bonds.push(x);
  return x;
}

/**
 * A tap on a bond: single, then double, then triple where both atoms have the room, then back to single. -> the new
 * order (the same one when nothing else fits).
 */
export function cycleBond(build, a, b) {
  const x = bondBetween(build, a, b);
  if (!x) return 0;
  const room = Math.min(freeBonds(build, a), freeBonds(build, b));
  if (x.order < 3 && room >= 1) x.order += 1;
  else x.order = 1;
  return x.order;
}

export function unbond(build, a, b) { build.bonds = build.bonds.filter(x => x !== bondBetween(build, a, b)); }

/** The groups of atoms joined by bonds: [[ids]], biggest first. */
export function pieces(build) {
  const seen = new Set(), out = [];
  for (const a of build.atoms) {
    if (seen.has(a.id)) continue;
    const group = [], stack = [a.id];
    seen.add(a.id);
    while (stack.length) {
      const id = stack.pop(); group.push(id);
      for (const b of build.bonds) {
        const o = b.a === id ? b.b : b.b === id ? b.a : null;
        if (o != null && !seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    out.push(group);
  }
  return out.sort((p, q) => q.length - p.length);
}

/**
 * The formula of some atoms, written the way chemists sort it (Hill order): carbon first, then hydrogen, then the rest
 * A to Z; with no carbon, everything A to Z. A count of 1 is left out. -> 'C2H6O'
 */
export function formulaOf(build, ids) {
  const count = {};
  for (const a of build.atoms) if (!ids || ids.includes(a.id)) count[a.el] = (count[a.el] || 0) + 1;
  const els = Object.keys(count);
  const order = els.includes('C') ? ['C', ...(els.includes('H') ? ['H'] : []), ...els.filter(e => e !== 'C' && e !== 'H').sort()] : els.sort();
  return order.map(e => e + (count[e] > 1 ? count[e] : '')).join('');
}
/** The formula's parts, for drawing subscripts: [['C', 2], ['H', 6], ['O', 1]]. A bracket's count multiplies it. */
export function formulaParts(f) {
  const out = [];
  const re = /\(([^)]*)\)(\d*)|([A-Z][a-z]?)(\d*)/g;
  for (const m of String(f).matchAll(re)) {
    if (m[3]) out.push([m[3], m[4] ? +m[4] : 1]);
    else { const k = m[2] ? +m[2] : 1; for (const [e, n] of formulaParts(m[1])) out.push([e, n * k]); }
  }
  return out;
}

// A short, steady hash of a line of text (FNV-1a), for the signature's labels.
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/**
 * Which molecule a set of atoms is, as one line that doesn't depend on the order the atoms were added. Each atom starts
 * labelled by its element; then, as many times as there are atoms, it takes a new label from its own and its
 * neighbours' (with the bond order), so each label comes to describe the atom's whole surroundings. The signature is
 * the sorted list of the final labels. Two builds with the same signature are the same molecule for this workshop (true
 * for every pair in LIBRARY: tests check it, isomers such as 2- and 3-methylpentane included).
 */
export function signatureOf(build, ids) {
  const set = new Set(ids || build.atoms.map(a => a.id));
  const atoms = build.atoms.filter(a => set.has(a.id));
  const near = new Map(atoms.map(a => [a.id, []]));
  for (const b of build.bonds) if (set.has(b.a) && set.has(b.b)) { near.get(b.a).push([b.b, b.order]); near.get(b.b).push([b.a, b.order]); }
  let label = new Map(atoms.map(a => [a.id, a.el]));
  for (let round = 0; round < atoms.length; round++) {
    const next = new Map();
    for (const a of atoms) next.set(a.id, hash(`${label.get(a.id)}(${near.get(a.id).map(([o, k]) => `${k}${label.get(o)}`).sort().join(',')})`));
    label = next;
  }
  return atoms.map(a => label.get(a.id)).sort().join('.');
}

/** Is every atom in these ids using all its bonds (a finished molecule)? */
export const complete = (build, ids) => ids.length > 1 && ids.every(id => freeBonds(build, id) === 0);

/** The molecule these atoms make: the LIBRARY entry, or null (unfinished, or one the workshop doesn't know). */
export function identify(build, ids) {
  if (!complete(build, ids)) return null;
  const f = formulaOf(build, ids), s = signatureOf(build, ids);
  return LIBRARY.find(m => m.formula === f && m.sig === s) || null;
}

/** Every finished molecule on the bench: [{ ids, mol (or null when unknown), formula }]. */
export function finished(build) {
  return pieces(build).filter(p => complete(build, p)).map(ids => ({ ids, mol: identify(build, ids), formula: formulaOf(build, ids) }));
}

/**
 * Reads the line notation in NAMES into a build (see there). Throws on anything it doesn't know or on an atom with
 * more bonds than its valence, so a typing slip in the list fails the tests at once.
 */
export function parseLine(line) {
  const b = newBuild();
  const stack = [], rings = {};
  let prev = null, order = 1, i = 0;
  const link = (x, y, o) => {
    b.bonds.push({ a: x, b: y, order: o });
    if (freeBonds(b, x) < 0 || freeBonds(b, y) < 0) throw new Error(`${line}: too many bonds at ${i}`);
  };
  while (i < line.length) {
    const ch = line[i];
    if (ch === '(') { stack.push(prev); i++; continue; }
    if (ch === ')') { prev = stack.pop(); i++; continue; }
    if (ch === '=' || ch === '#' || ch === '-') { order = ch === '=' ? 2 : ch === '#' ? 3 : 1; i++; continue; }
    if (/\d/.test(ch)) {
      if (rings[ch]) { link(rings[ch].id, prev, Math.max(order, rings[ch].order)); delete rings[ch]; }
      else rings[ch] = { id: prev, order };
      order = 1; i++; continue;
    }
    let el;
    if (line.startsWith('[H]', i)) { el = 'H'; i += 3; }
    else if (ELEMENTS[line.slice(i, i + 2)] && /[a-z]/.test(line[i + 1] || '')) { el = line.slice(i, i + 2); i += 2; }
    else if (ELEMENTS[ch]) { el = ch; i++; }
    else throw new Error(`${line}: what is "${ch}"?`);
    const a = addAtom(b, el);
    a.explicit = true;
    if (prev != null) link(prev, a.id, order);
    prev = a.id; order = 1;
  }
  if (Object.keys(rings).length) throw new Error(`${line}: a ring left open`);
  for (const a of b.atoms.filter(x => x.explicit)) {
    if (a.el === 'H') continue;
    for (let n = freeBonds(b, a.id); n > 0; n--) b.bonds.push({ a: a.id, b: addAtom(b, 'H').id, order: 1 });
  }
  for (const a of b.atoms) delete a.explicit;
  return b;
}

/** The line notation for each LIBRARY key. */
export const RECIPES = Object.fromEntries(NAMES.map(([key, , , line]) => [key, line]));

/** A ready-made build of a LIBRARY molecule (the guide's examples, the tests). key: LIBRARY key. */
export function buildOf(key) {
  if (!RECIPES[key]) throw new Error(`no molecule ${key}`);
  return parseLine(RECIPES[key]);
}

/** Every molecule the workshop knows: { key, name, shown, formula (Hill order), sig, size (atoms) }. */
export const LIBRARY = NAMES.map(([key, name, shown]) => {
  const b = buildOf(key);
  return { key, name, shown, formula: formulaOf(b), sig: signatureOf(b), size: b.atoms.length };
});

/** Lone pairs an atom keeps (for the shape): its outer electrons minus those it shares, in pairs. */
const OUTER = { H: 1, C: 4, N: 5, O: 6, F: 7, Cl: 7, Br: 7, I: 7, S: 6, P: 5 };
export function lonePairs(build, id) {
  const a = build.atoms.find(x => x.id === id);
  return Math.max(0, Math.floor((OUTER[a.el] - bondsUsed(build, id)) / 2));
}

// Ideal directions around an atom by how many things surround it (bonded atoms plus lone pairs) and how many of those
// are lone pairs, as unit vectors; the bonded atoms take the first ones. The angles are the measured ones: water bent at
// 104.5 degrees, ammonia a pyramid at 107, methane 109.5, a flat 120, a straight 180.
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
function pyramid(angle, n) {
  // n bonds around the -z axis, each pair angle apart (n = 3), lone pair up +z
  const c = Math.cos((angle * Math.PI) / 180), k = Math.cos((2 * Math.PI) / n);
  const a = Math.acos(Math.sqrt((c - k) / (1 - k)));
  return Array.from({ length: n }, (_, i) => [Math.sin(a) * Math.cos((2 * Math.PI * i) / n), Math.sin(a) * Math.sin((2 * Math.PI * i) / n), -Math.cos(a)]);
}
export function directions(total, lone) {
  if (total <= 1) return [[1, 0, 0]];
  if (total === 2) return [[1, 0, 0], [-1, 0, 0]];
  if (total === 3) {
    const tri = [[1, 0, 0], [-0.5, 0.866025, 0], [-0.5, -0.866025, 0]];
    if (lone !== 1) return tri;
    const h = (119 / 2) * (Math.PI / 180); // a bent pair at about 119 degrees, the lone pair opposite
    return [[Math.sin(h), -Math.cos(h), 0], [-Math.sin(h), -Math.cos(h), 0], [0, 1, 0]];
  }
  if (lone === 1) return [...pyramid(107, 3), [0, 0, 1]];
  if (lone === 2) {
    const h = (104.5 / 2) * (Math.PI / 180);
    return [[Math.sin(h), 0, -Math.cos(h)], [-Math.sin(h), 0, -Math.cos(h)], [0, 0.8, 0.6], [0, -0.8, 0.6]];
  }
  if (lone === 3) return [[0, 0, -1], ...pyramid(109.5, 3).map(([x, y, z]) => [x, y, -z])];
  return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(unit);
}
/** The rotation taking unit vector u onto unit vector v, as a function on vectors (Rodrigues). */
function rotator(u, v) {
  const c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  if (c > 0.999999) return w => w;
  if (c < -0.999999) { const ax = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const k = unit([u[1] * ax[2] - u[2] * ax[1], u[2] * ax[0] - u[0] * ax[2], u[0] * ax[1] - u[1] * ax[0]]); return w => { const d = 2 * (k[0] * w[0] + k[1] * w[1] + k[2] * w[2]); return [d * k[0] - w[0], d * k[1] - w[1], d * k[2] - w[2]]; }; }
  const k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = Math.hypot(...k), n = k.map(x => x / s);
  return w => {
    const cr = [n[1] * w[2] - n[2] * w[1], n[2] * w[0] - n[0] * w[2], n[0] * w[1] - n[1] * w[0]], d = n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
    return [0, 1, 2].map(i => w[i] * c + cr[i] * s + n[i] * d * (1 - c));
  };
}

/**
 * A 3D shape for a finished molecule: { [id]: [x, y, z] }, centred. Each atom's bonded neighbours and lone pairs point
 * in the ideal directions above (the electron pairs around an atom push as far apart as they can), starting from the
 * atom with the most bonds and walking out along the bonds; bonds to hydrogen are shorter. The same molecule always gets
 * the same shape. A molecule with a ring is then eased into place (relax, below), so a benzene ring lies flat.
 */
export function shape3d(build, ids) {
  const set = ids || build.atoms.map(a => a.id);
  const el = id => build.atoms.find(a => a.id === id).el;
  const bonds = build.bonds.filter(b => set.includes(b.a) && set.includes(b.b));
  const near = id => bonds.filter(b => b.a === id || b.b === id).map(b => ({ id: b.a === id ? b.b : b.a, order: b.order }));
  const len = (a, b, order) => (el(a) === 'H' || el(b) === 'H' ? 1.15 : 1.55) - (order - 1) * 0.1;
  const root = [...set].sort((a, b) => near(b).length - near(a).length || a - b)[0];
  const P = { [root]: [0, 0, 0] }, from = { [root]: null };
  const queue = [root];
  while (queue.length) {
    const c = queue.shift();
    const kids = near(c).filter(n => !(n.id in P));
    const total = near(c).length + lonePairs(build, c);
    let dirs = directions(total, lonePairs(build, c));
    if (from[c] != null) {
      // the first ideal direction points back at the atom we came from
      const back = unit([0, 1, 2].map(k => P[from[c]][k] - P[c][k]));
      const rot = rotator(unit(dirs[0]), back);
      dirs = dirs.map(d => rot(unit(d))).slice(1);
    }
    kids.forEach((n, i) => {
      const d = unit(dirs[i] || [1, 0, 0]);
      P[n.id] = [0, 1, 2].map(k => P[c][k] + d[k] * len(c, n.id, n.order));
      from[n.id] = c; queue.push(n.id);
    });
  }
  for (const id of set) if (!(id in P)) P[id] = [0, 0, 0];
  if (bonds.length >= set.length) relax(P, set, bonds, near, len, c => lonePairs(build, c));
  const mid = [0, 1, 2].map(k => set.reduce((s, id) => s + P[id][k], 0) / set.length);
  for (const id of set) P[id] = P[id].map((x, k) => x - mid[k]);
  return P;
}

/** The angle at atom c between atoms a and b in a shape, in degrees (for the tests and the "bond angle" readout). */
export function angleAt(P, c, a, b) {
  const u = [0, 1, 2].map(k => P[a][k] - P[c][k]), v = [0, 1, 2].map(k => P[b][k] - P[c][k]);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot / (Math.hypot(...u) * Math.hypot(...v))))) * 180) / Math.PI;
}

// The ideal angle at an atom with this many bonded atoms and lone pairs around it (degrees).
const idealAngle = (bonded, lone) => (bonded + lone <= 2 ? 180 : bonded + lone === 3 ? 120 : lone === 1 ? 107 : lone === 2 ? 104.5 : 109.5);

/**
 * Eases a ring molecule's shape: each bond pulls to its length, each pair of neighbours of one atom to the distance that
 * makes the ideal angle there, and atoms further apart push off when closer than 2. A small ring can't have its ideal
 * angles (cyclopropane's are 60 degrees); it settles as near as it can, as the real one does.
 */
const ITER = 1500, STEP = 0.25; // settles every ring in LIBRARY (tests check benzene lies flat)
function relax(P, set, bonds, near, len, lone) {
  const want = [];
  for (const b of bonds) want.push([b.a, b.b, len(b.a, b.b, b.order)]);
  const close = new Set(bonds.map(b => `${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`));
  for (const c of set) {
    const n = near(c), th = (idealAngle(n.length, lone(c)) * Math.PI) / 180;
    for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) {
      if (bonds.some(b => (b.a === n[i].id && b.b === n[j].id) || (b.a === n[j].id && b.b === n[i].id))) continue; // a 3-ring
      const p = len(c, n[i].id, n[i].order), q = len(c, n[j].id, n[j].order);
      want.push([n[i].id, n[j].id, Math.sqrt(p * p + q * q - 2 * p * q * Math.cos(th)), 0.5]);
      close.add(`${Math.min(n[i].id, n[j].id)}-${Math.max(n[i].id, n[j].id)}`);
    }
  }
  const ids = [...set];
  const flat = ids.filter(c => near(c).length === 3 && lone(c) === 0);
  // Start untangled: the heavier atoms round a circle in the order they were added (a ring's atoms come one after
  // another, so its polygon starts the right way round), each hydrogen just outside the atom it's on.
  const heavy = ids.filter(id => near(id).length > 1).sort((a, b) => a - b), R = 0.45 * heavy.length + 1;
  heavy.forEach((id, k) => { const t = (2 * Math.PI * k) / heavy.length; P[id] = [R * Math.cos(t), R * Math.sin(t), 0]; });
  ids.filter(id => near(id).length <= 1).forEach((id, k) => {
    const host = near(id)[0] ? P[near(id)[0].id] : [0, 0, 0], l = Math.hypot(host[0], host[1]) || 1, t = 0.6 * Math.sin(k * 2.3);
    P[id] = [host[0] + (1.1 * (host[0] * Math.cos(t) - host[1] * Math.sin(t))) / l, host[1] + (1.1 * (host[0] * Math.sin(t) + host[1] * Math.cos(t))) / l, 0];
  });
  for (let it = 0; it < 2 * ITER; it++) {
    const flatPhase = it < ITER; // first settle it flat (a flat ring starts right), then let it go 3D
    const move = Object.fromEntries(ids.map(id => [id, [0, 0, 0]]));
    const pull = (a, b, target, w) => {
      const v = [0, 1, 2].map(k => P[b][k] - P[a][k]), d = Math.hypot(...v) || 1e-6, f = (w * (d - target)) / d / 2;
      for (let k = 0; k < 3; k++) { move[a][k] += f * v[k]; move[b][k] -= f * v[k]; }
    };
    for (const [a, b, t, w = 1] of want) pull(a, b, t, w);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j];
      if (close.has(`${Math.min(a, b)}-${Math.max(a, b)}`)) continue;
      const d = Math.hypot(...[0, 1, 2].map(k => P[b][k] - P[a][k]));
      if (d < 2) pull(a, b, 2, 0.3);
    }
    // an atom with three neighbours and no lone pair lies flat among them (so a benzene ring is flat)
    for (const c of flat) {
      const [a, b, d] = near(c).map(x => P[x.id]);
      const u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => d[k] - a[k]);
      const nv = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...nv) || 1e-6;
      const h = [0, 1, 2].reduce((sum, k) => sum + (P[c][k] - a[k]) * nv[k], 0) / l;
      for (let k = 0; k < 3; k++) {
        move[c][k] -= 1 * h * nv[k] / l;
        for (const x of near(c)) move[x.id][k] += (1 * h * nv[k]) / l / 3;
      }
    }
    for (const id of ids) for (let k = 0; k < 3; k++) P[id][k] += STEP * move[id][k];
    if (flatPhase) for (const id of ids) P[id][2] = it === ITER - 1 ? 0.3 * Math.sin(id * 2.9) : 0;
  }
}
