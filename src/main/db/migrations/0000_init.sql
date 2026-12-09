CREATE TABLE `app_user` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`recovery_key_hash` text NOT NULL,
	`last_login_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `app_user_username_unique` ON `app_user` (`username`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`action` text NOT NULL,
	`doc_type` text,
	`doc_id` integer,
	`details` text,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `backup_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`file_path` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`kind` text NOT NULL,
	`at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `brand` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brand_name_unique` ON `brand` (`name`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_name_unique` ON `category` (`name`);--> statement-breakpoint
CREATE TABLE `customer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`opening_balance_paise` integer DEFAULT 0 NOT NULL,
	`is_walk_in` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customer_phone_idx` ON `customer` (`phone`);--> statement-breakpoint
CREATE TABLE `expense` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expense_type_id` integer NOT NULL,
	`expense_date` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`mode` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'final' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`expense_type_id`) REFERENCES `expense_type`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `expense_type` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expense_type_name_unique` ON `expense_type` (`name`);--> statement-breakpoint
CREATE TABLE `financial_year` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`label` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`is_current` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `financial_year_label_unique` ON `financial_year` (`label`);--> statement-breakpoint
CREATE TABLE `number_series` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`doc_type` text NOT NULL,
	`financial_year_id` integer NOT NULL,
	`prefix` text NOT NULL,
	`next_number` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`financial_year_id`) REFERENCES `financial_year`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `number_series_doc_fy` ON `number_series` (`doc_type`,`financial_year_id`);--> statement-breakpoint
CREATE TABLE `payment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`direction` text NOT NULL,
	`party_type` text NOT NULL,
	`party_id` integer NOT NULL,
	`mode` text NOT NULL,
	`amount_paise` integer NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`payment_date` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'final' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_number_unique` ON `payment` (`number`);--> statement-breakpoint
CREATE INDEX `payment_party_idx` ON `payment` (`party_type`,`party_id`);--> statement-breakpoint
CREATE TABLE `payment_allocation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`payment_id` integer NOT NULL,
	`doc_type` text NOT NULL,
	`doc_id` integer,
	`amount_paise` integer NOT NULL,
	FOREIGN KEY (`payment_id`) REFERENCES `payment`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `product` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`part_no` text DEFAULT '' NOT NULL,
	`model_no` text DEFAULT '' NOT NULL,
	`category_id` integer,
	`brand_id` integer,
	`unit_id` integer NOT NULL,
	`hsn` text DEFAULT '' NOT NULL,
	`gst_rate_bp` integer DEFAULT 0 NOT NULL,
	`purchase_price_paise` integer DEFAULT 0 NOT NULL,
	`selling_price_paise` integer DEFAULT 0 NOT NULL,
	`avg_cost_paise` integer DEFAULT 0 NOT NULL,
	`stock_milli` integer DEFAULT 0 NOT NULL,
	`low_stock_milli` integer DEFAULT 0 NOT NULL,
	`track_serial` integer DEFAULT false NOT NULL,
	`warranty_months` integer DEFAULT 0 NOT NULL,
	`specs` text DEFAULT '' NOT NULL,
	`image_path` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brand`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`unit_id`) REFERENCES `unit`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `product_name_idx` ON `product` (`name`);--> statement-breakpoint
CREATE INDEX `product_part_idx` ON `product` (`part_no`);--> statement-breakpoint
CREATE TABLE `purchase` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`idempotency_key` text NOT NULL,
	`vendor_id` integer NOT NULL,
	`vendor_bill_no` text DEFAULT '' NOT NULL,
	`vendor_bill_date` text NOT NULL,
	`has_gst` integer DEFAULT true NOT NULL,
	`subtotal_paise` integer DEFAULT 0 NOT NULL,
	`gst_paise` integer DEFAULT 0 NOT NULL,
	`other_charges_paise` integer DEFAULT 0 NOT NULL,
	`round_off_paise` integer DEFAULT 0 NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`cancel_reason` text,
	`notes` text DEFAULT '' NOT NULL,
	`finalized_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`vendor_id`) REFERENCES `vendor`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_number_unique` ON `purchase` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_idempotency_key_unique` ON `purchase` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `purchase_vendor_idx` ON `purchase` (`vendor_id`);--> statement-breakpoint
CREATE INDEX `purchase_date_idx` ON `purchase` (`vendor_bill_date`);--> statement-breakpoint
CREATE TABLE `purchase_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`purchase_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`qty_milli` integer NOT NULL,
	`rate_paise` integer NOT NULL,
	`taxable_paise` integer NOT NULL,
	`gst_rate_bp` integer DEFAULT 0 NOT NULL,
	`gst_paise` integer DEFAULT 0 NOT NULL,
	`line_cost_paise` integer NOT NULL,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchase`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `purchase_return` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`purchase_id` integer NOT NULL,
	`return_date` text NOT NULL,
	`total_paise` integer NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchase`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_return_number_unique` ON `purchase_return` (`number`);--> statement-breakpoint
CREATE TABLE `purchase_return_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`purchase_return_id` integer NOT NULL,
	`purchase_line_id` integer NOT NULL,
	`qty_milli` integer NOT NULL,
	`amount_paise` integer NOT NULL,
	FOREIGN KEY (`purchase_return_id`) REFERENCES `purchase_return`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`purchase_line_id`) REFERENCES `purchase_line`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `quotation` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`customer_id` integer NOT NULL,
	`quote_date` text NOT NULL,
	`valid_until` text,
	`subtotal_paise` integer DEFAULT 0 NOT NULL,
	`discount_paise` integer DEFAULT 0 NOT NULL,
	`round_off_paise` integer DEFAULT 0 NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`converted_sale_id` integer,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`converted_sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `quotation_number_unique` ON `quotation` (`number`);--> statement-breakpoint
CREATE TABLE `quotation_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`quotation_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`name_snapshot` text NOT NULL,
	`qty_milli` integer NOT NULL,
	`rate_paise` integer NOT NULL,
	`discount_paise` integer DEFAULT 0 NOT NULL,
	`net_paise` integer NOT NULL,
	FOREIGN KEY (`quotation_id`) REFERENCES `quotation`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sale` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`doc_kind` text DEFAULT 'BOS' NOT NULL,
	`idempotency_key` text NOT NULL,
	`customer_id` integer NOT NULL,
	`customer_snapshot` text,
	`shop_snapshot` text,
	`bill_date` text NOT NULL,
	`subtotal_paise` integer DEFAULT 0 NOT NULL,
	`line_discount_paise` integer DEFAULT 0 NOT NULL,
	`bill_discount_paise` integer DEFAULT 0 NOT NULL,
	`tax_paise` integer DEFAULT 0 NOT NULL,
	`round_off_paise` integer DEFAULT 0 NOT NULL,
	`total_paise` integer DEFAULT 0 NOT NULL,
	`paid_paise` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`cancel_reason` text,
	`quotation_id` integer,
	`notes` text DEFAULT '' NOT NULL,
	`finalized_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sale_number_unique` ON `sale` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `sale_idempotency_key_unique` ON `sale` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `sale_customer_idx` ON `sale` (`customer_id`);--> statement-breakpoint
CREATE INDEX `sale_date_idx` ON `sale` (`bill_date`);--> statement-breakpoint
CREATE TABLE `sale_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`name_snapshot` text NOT NULL,
	`part_no_snapshot` text DEFAULT '' NOT NULL,
	`unit_snapshot` text NOT NULL,
	`hsn_snapshot` text DEFAULT '' NOT NULL,
	`qty_milli` integer NOT NULL,
	`rate_paise` integer NOT NULL,
	`gross_paise` integer NOT NULL,
	`line_discount_paise` integer DEFAULT 0 NOT NULL,
	`bill_discount_share_paise` integer DEFAULT 0 NOT NULL,
	`net_paise` integer NOT NULL,
	`gst_rate_bp` integer DEFAULT 0 NOT NULL,
	`tax_paise` integer DEFAULT 0 NOT NULL,
	`unit_cost_paise` integer DEFAULT 0 NOT NULL,
	`cost_paise` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sales_return` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text,
	`sale_id` integer NOT NULL,
	`return_date` text NOT NULL,
	`refund_mode` text NOT NULL,
	`total_paise` integer NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_return_number_unique` ON `sales_return` (`number`);--> statement-breakpoint
CREATE TABLE `sales_return_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sales_return_id` integer NOT NULL,
	`sale_line_id` integer NOT NULL,
	`qty_milli` integer NOT NULL,
	`amount_paise` integer NOT NULL,
	`cost_paise` integer NOT NULL,
	FOREIGN KEY (`sales_return_id`) REFERENCES `sales_return`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_line_id`) REFERENCES `sale_line`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `serial_number` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`serial_no` text NOT NULL,
	`purchase_line_id` integer,
	`sale_line_id` integer,
	`status` text DEFAULT 'in_stock' NOT NULL,
	`warranty_until` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`purchase_line_id`) REFERENCES `purchase_line`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_line_id`) REFERENCES `sale_line`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `serial_product_no` ON `serial_number` (`product_id`,`serial_no`);--> statement-breakpoint
CREATE TABLE `service_record` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`serial_number_id` integer NOT NULL,
	`service_date` text NOT NULL,
	`problem` text NOT NULL,
	`action` text DEFAULT '' NOT NULL,
	`charge_paise` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`serial_number_id`) REFERENCES `serial_number`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`shop_name` text NOT NULL,
	`address_line1` text DEFAULT '' NOT NULL,
	`address_line2` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`pincode` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`state_name` text DEFAULT 'Tamil Nadu' NOT NULL,
	`state_code` text DEFAULT '33' NOT NULL,
	`logo_path` text,
	`gst_scheme` text DEFAULT 'composition' NOT NULL,
	`composition_rate_bp` integer DEFAULT 0 NOT NULL,
	`round_off_to_rupee` integer DEFAULT true NOT NULL,
	`bill_footer` text DEFAULT 'Thank you for your business!' NOT NULL,
	`bill_terms` text DEFAULT 'Goods once sold will be taken back only as per shop policy.' NOT NULL,
	`external_backup_folder` text,
	`idle_lock_minutes` integer DEFAULT 15 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_movement` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`movement_date` text NOT NULL,
	`qty_change_milli` integer NOT NULL,
	`doc_type` text NOT NULL,
	`doc_id` integer,
	`unit_cost_paise` integer DEFAULT 0 NOT NULL,
	`balance_after_milli` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_movement_product_idx` ON `stock_movement` (`product_id`,`id`);--> statement-breakpoint
CREATE TABLE `unit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`decimals_allowed` integer DEFAULT false NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unit_name_unique` ON `unit` (`name`);--> statement-breakpoint
CREATE TABLE `vendor` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`opening_balance_paise` integer DEFAULT 0 NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime')) NOT NULL
);
